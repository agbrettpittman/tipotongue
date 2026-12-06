import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

export function photosDir(): Directory {
  const dir = new Directory(Paths.document, 'photos');
  if (!dir.exists) dir.create({ intermediates: true });
  return dir;
}

/** Copies an image into app storage; a new file name per save busts the image cache. */
export async function storePhoto(sourceUri: string, personId: string, previousPath?: string | null): Promise<string> {
  const dest = new File(photosDir(), `${personId}-${Date.now()}.jpg`);
  await new File(sourceUri).copy(dest);
  if (previousPath) deletePhoto(previousPath);
  return dest.uri;
}

export function deletePhoto(path: string): void {
  try {
    const file = new File(path);
    if (file.exists) file.delete();
  } catch {
    // Already gone.
  }
}

const OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  allowsEditing: true,
  aspect: [1, 1],
  quality: 0.8,
};

export async function pickPhoto(from: 'camera' | 'library'): Promise<string | null> {
  if (from === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return null;
    const result = await ImagePicker.launchCameraAsync(OPTIONS);
    return result.canceled ? null : result.assets[0].uri;
  }
  const result = await ImagePicker.launchImageLibraryAsync(OPTIONS);
  return result.canceled ? null : result.assets[0].uri;
}

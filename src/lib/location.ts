import * as Location from 'expo-location';

export type Place = { lat: number; lng: number; label: string | null };

export async function currentPlace(): Promise<Place | null> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (!perm.granted) return null;
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  const { latitude: lat, longitude: lng } = pos.coords;
  let label: string | null = null;
  try {
    const [addr] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
    if (addr) label = [addr.name && addr.name !== addr.street ? addr.name : null, addr.city ?? addr.subregion].filter(Boolean).join(', ') || null;
  } catch {
    // Geocoder unavailable; coordinates are still saved.
  }
  return { lat, lng, label };
}

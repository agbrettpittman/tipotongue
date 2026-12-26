package dev.tipotongue.phonecontacts

import android.content.ContentProviderOperation
import android.content.ContentResolver
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.ContactsContract
import android.provider.ContactsContract.AggregationExceptions
import android.provider.ContactsContract.CommonDataKinds.Email
import android.provider.ContactsContract.CommonDataKinds.Phone
import android.provider.ContactsContract.CommonDataKinds.Photo
import android.provider.ContactsContract.CommonDataKinds.StructuredName
import android.provider.ContactsContract.Data
import android.provider.ContactsContract.RawContacts
import expo.modules.kotlin.exception.CodedException
import java.io.ByteArrayOutputStream

// Accounts that don't take edits, for when their sync adapter doesn't say so.
private val READ_ONLY_ACCOUNT = Regex("""\bsim\d*\b|whatsapp|telegram|securesms""", RegexOption.IGNORE_CASE)

// The provider stores photos at most this big, and a full-size one can exceed the 1 MB call limit.
private const val PHOTO_EDGE = 720

// The provider refuses batches of 500 or more.
private const val MAX_BATCH = 400

class ContactGoneException : CodedException("The phone contact no longer exists")
class PhotoUnreadableException : CodedException("Could not read the photo")

/** Works on raw contacts: the per-account copies Android merges into the one contact people see. */
class ContactStore(private val resolver: ContentResolver) {
  fun copies(contactId: String?): List<ContactCopy> {
    val readOnlyTypes = ContentResolver.getSyncAdapterTypes()
      .filter { it.authority == ContactsContract.AUTHORITY && !it.supportsUploading() }
      .map { it.accountType }
      .toSet()
    val args = contactId?.let { arrayOf(it) }
    val copies = linkedMapOf<String, ContactCopy>()

    resolver.query(
      RawContacts.CONTENT_URI,
      arrayOf(
        RawContacts._ID,
        RawContacts.CONTACT_ID,
        RawContacts.ACCOUNT_TYPE,
        RawContacts.ACCOUNT_NAME
      ),
      "${RawContacts.DELETED} = 0 AND ${RawContacts.CONTACT_ID} " + if (args == null) "IS NOT NULL" else "= ?",
      args,
      RawContacts._ID
    )?.use { c ->
      while (c.moveToNext()) {
        val type = c.getString(2)
        copies[c.getString(0)] = ContactCopy(
          id = c.getString(0),
          contactId = c.getString(1),
          accountType = type,
          accountName = c.getString(3),
          readOnly = type in readOnlyTypes || (type != null && READ_ONLY_ACCOUNT.containsMatchIn(type))
        )
      }
    }

    resolver.query(
      Data.CONTENT_URI,
      arrayOf(
        Data.RAW_CONTACT_ID,
        Data.MIMETYPE,
        Data.DATA1,
        StructuredName.GIVEN_NAME,
        StructuredName.MIDDLE_NAME,
        StructuredName.FAMILY_NAME
      ),
      // Photos keep their bytes in DATA15 and leave DATA1 empty.
      "(${Data.DATA1} IS NOT NULL OR (${Data.MIMETYPE} = '${Photo.CONTENT_ITEM_TYPE}' AND ${Photo.PHOTO} IS NOT NULL))" +
        if (args == null) "" else " AND ${Data.CONTACT_ID} = ?",
      args,
      Data._ID
    )?.use { c ->
      while (c.moveToNext()) {
        val copy = copies[c.getString(0)] ?: continue
        val value = c.getString(2)?.trim().orEmpty()
        when (val type = c.getString(1)) {
          StructuredName.CONTENT_ITEM_TYPE -> {
            copy.displayName = value.ifEmpty { null }
            copy.givenName = c.getString(3)
            copy.middleName = c.getString(4)
            copy.familyName = c.getString(5)
          }
          Phone.CONTENT_ITEM_TYPE -> if (value.isNotEmpty()) copy.phones.add(value)
          Email.CONTENT_ITEM_TYPE -> if (value.isNotEmpty()) copy.emails.add(value)
          else -> if (value.isNotEmpty() || type == Photo.CONTENT_ITEM_TYPE) copy.otherTypes.add(type)
        }
      }
    }
    return copies.values.toList()
  }

  fun update(contactId: String, edits: List<CopyEdit>, name: NameEdit?, photoUri: String?): String {
    val rawIds = rawIds(listOf(contactId))
    // A copy that has since moved to another contact isn't ours to change.
    val current = edits.filter { it.id in rawIds }
    if (current.isEmpty()) throw ContactGoneException()
    val photo = photoUri?.let { readPhoto(Uri.parse(it)) }

    val operations = mutableListOf<ContentProviderOperation>()
    // Copies whose names differ can otherwise come apart into separate contacts.
    if (name != null) operations += keepTogether(rawIds)
    for (edit in current) {
      if (name != null && edit.setName) operations += setName(edit.id, name)
      edit.phones.mapTo(operations) { insert(edit.id, Phone.CONTENT_ITEM_TYPE, it, phoneType(it.label)) }
      edit.emails.mapTo(operations) { insert(edit.id, Email.CONTENT_ITEM_TYPE, it, emailType(it.label)) }
    }
    apply(operations)
    if (photo != null) {
      for (edit in current) if (edit.setPhoto) apply(listOf(setPhoto(edit.id, photo)))
    }
    return contactIdOf(current.first().id)
  }

  fun join(contactIds: List<String>): String {
    val rawIds = rawIds(contactIds)
    if (rawIds.isEmpty()) throw ContactGoneException()
    apply(keepTogether(rawIds))
    return contactIdOf(rawIds.first())
  }

  private fun apply(operations: List<ContentProviderOperation>) {
    for (batch in operations.chunked(MAX_BATCH)) resolver.applyBatch(ContactsContract.AUTHORITY, ArrayList(batch))
  }

  private fun rawIds(contactIds: List<String>): List<String> {
    val marks = contactIds.joinToString(",") { "?" }
    return resolver.query(
      RawContacts.CONTENT_URI,
      arrayOf(RawContacts._ID),
      "${RawContacts.DELETED} = 0 AND ${RawContacts.CONTACT_ID} IN ($marks)",
      contactIds.toTypedArray(),
      RawContacts._ID
    )?.use { c -> buildList { while (c.moveToNext()) add(c.getString(0)) } }.orEmpty()
  }

  private fun contactIdOf(rawId: String): String =
    resolver.query(
      RawContacts.CONTENT_URI,
      arrayOf(RawContacts.CONTACT_ID),
      "${RawContacts._ID} = ?",
      arrayOf(rawId),
      null
    )?.use { c -> if (c.moveToFirst()) c.getString(0) else null } ?: throw ContactGoneException()

  private fun keepTogether(rawIds: List<String>) = rawIds.flatMapIndexed { i, a ->
    rawIds.drop(i + 1).map { b ->
      ContentProviderOperation.newUpdate(AggregationExceptions.CONTENT_URI)
        .withValue(AggregationExceptions.TYPE, AggregationExceptions.TYPE_KEEP_TOGETHER)
        .withValue(AggregationExceptions.RAW_CONTACT_ID1, a)
        .withValue(AggregationExceptions.RAW_CONTACT_ID2, b)
        .build()
    }
  }

  /** Updates the copy's row of this type, or adds one if it has none. */
  private fun upsert(rawId: String, mimeType: String): ContentProviderOperation.Builder {
    val dataId = resolver.query(
      Data.CONTENT_URI,
      arrayOf(Data._ID),
      "${Data.RAW_CONTACT_ID} = ? AND ${Data.MIMETYPE} = ?",
      arrayOf(rawId, mimeType),
      Data._ID
    )?.use { c -> if (c.moveToFirst()) c.getString(0) else null }
    return if (dataId != null) {
      ContentProviderOperation.newUpdate(Data.CONTENT_URI).withSelection("${Data._ID} = ?", arrayOf(dataId))
    } else {
      ContentProviderOperation.newInsert(Data.CONTENT_URI)
        .withValue(Data.RAW_CONTACT_ID, rawId)
        .withValue(Data.MIMETYPE, mimeType)
    }
  }

  private fun setName(rawId: String, name: NameEdit) =
    upsert(rawId, StructuredName.CONTENT_ITEM_TYPE)
      .withValue(StructuredName.GIVEN_NAME, name.givenName)
      // Middle names are part of givenName here.
      .withValue(StructuredName.MIDDLE_NAME, null)
      .withValue(StructuredName.FAMILY_NAME, name.familyName)
      .build()

  private fun setPhoto(rawId: String, photo: ByteArray) =
    upsert(rawId, Photo.CONTENT_ITEM_TYPE).withValue(Photo.PHOTO, photo).build()

  private fun insert(rawId: String, mimeType: String, entry: LabeledValue, type: Int?) =
    ContentProviderOperation.newInsert(Data.CONTENT_URI)
      .withValue(Data.RAW_CONTACT_ID, rawId)
      .withValue(Data.MIMETYPE, mimeType)
      .withValue(Data.DATA1, entry.value)
      .withValue(Data.DATA2, type ?: Phone.TYPE_CUSTOM)
      .withValue(Data.DATA3, if (type == null) entry.label else null)
      .build()

  private fun phoneType(label: String?) = when (label?.trim()?.lowercase()) {
    null, "", "mobile", "cell" -> Phone.TYPE_MOBILE
    "home" -> Phone.TYPE_HOME
    "work" -> Phone.TYPE_WORK
    "main" -> Phone.TYPE_MAIN
    "other" -> Phone.TYPE_OTHER
    else -> null
  }

  private fun emailType(label: String?) = when (label?.trim()?.lowercase()) {
    null, "", "home" -> Email.TYPE_HOME
    "work" -> Email.TYPE_WORK
    "mobile" -> Email.TYPE_MOBILE
    "other" -> Email.TYPE_OTHER
    else -> null
  }

  private fun readPhoto(uri: Uri): ByteArray {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
    val options = BitmapFactory.Options().apply {
      inSampleSize = 1
      while (maxOf(bounds.outWidth, bounds.outHeight) / (inSampleSize * 2) >= PHOTO_EDGE) inSampleSize *= 2
    }
    val decoded = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, options) }
      ?: throw PhotoUnreadableException()
    val scale = PHOTO_EDGE.toFloat() / maxOf(decoded.width, decoded.height)
    val bitmap = if (scale < 1) {
      Bitmap.createScaledBitmap(decoded, (decoded.width * scale).toInt(), (decoded.height * scale).toInt(), true)
    } else {
      decoded
    }
    return ByteArrayOutputStream().also { bitmap.compress(Bitmap.CompressFormat.JPEG, 85, it) }.toByteArray()
  }
}

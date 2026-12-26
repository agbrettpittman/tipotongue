package dev.tipotongue.phonecontacts

import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

class ContactCopy(
  @Field val id: String,
  @Field val contactId: String,
  @Field val accountType: String?,
  @Field val accountName: String?,
  @Field val readOnly: Boolean
) : Record {
  @Field var displayName: String? = null
  @Field var givenName: String? = null
  @Field var middleName: String? = null
  @Field var familyName: String? = null
  @Field val phones: MutableList<String> = mutableListOf()
  @Field val emails: MutableList<String> = mutableListOf()
  @Field val otherTypes: MutableList<String> = mutableListOf()
}

class LabeledValue : Record {
  @Field val value: String = ""
  @Field val label: String? = null
}

class NameEdit : Record {
  @Field val givenName: String = ""
  @Field val familyName: String? = null
}

class CopyEdit : Record {
  @Field val id: String = ""
  @Field val setName: Boolean = false
  @Field val setPhoto: Boolean = false
  @Field val phones: List<LabeledValue> = emptyList()
  @Field val emails: List<LabeledValue> = emptyList()
}

class PhoneContactsModule : Module() {
  private val store
    get() = ContactStore((appContext.reactContext ?: throw Exceptions.ReactContextLost()).contentResolver)

  override fun definition() = ModuleDefinition {
    Name("PhoneContacts")

    AsyncFunction("getCopies") Coroutine { contactId: String? ->
      withContext(Dispatchers.IO) { store.copies(contactId) }
    }

    AsyncFunction("updateCopies") Coroutine { contactId: String, edits: List<CopyEdit>, name: NameEdit?, photoUri: String? ->
      withContext(Dispatchers.IO) { store.update(contactId, edits, name, photoUri) }
    }

    AsyncFunction("joinContacts") Coroutine { contactIds: List<String> ->
      withContext(Dispatchers.IO) { store.join(contactIds) }
    }
  }
}

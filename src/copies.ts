// Las copias no consumen la cuota de localStorage del borrador principal.
// El listado lee solo metadatos, incluso si hay imágenes grandes en los documentos.
export interface CopyInfo {
  id: string
  revision: string
  name: string
  updated: number
  docBytes: number
  chatBytes: number
}
export const newCopyId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('')

let opening: Promise<IDBDatabase> | undefined
export function openCopies() {
  return opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('trazo.copias', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('info', { keyPath: 'revision' }).createIndex('id', 'id', { unique: true })
      req.result.createObjectStore('data')
    }
    req.onerror = () => reject(req.error)
    req.onsuccess = () => resolve(req.result)
  })
}

function finished(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
  })
}

export async function listCopies(): Promise<CopyInfo[]> {
  const db = await openCopies()
  const tx = db.transaction('info')
  const rows = tx.objectStore('info').index('id').getAll()
  await finished(tx)
  return rows.result.filter((r) => !r.deleted).sort((a, b) => b.updated - a.updated)
}

export async function readCopy(db: IDBDatabase, id: string) {
  const tx = db.transaction(['info', 'data'])
  const info = tx.objectStore('info').index('id').get(id)
  const doc = tx.objectStore('data').get(id)
  const chat = tx.objectStore('data').get('chat.' + id)
  await finished(tx)
  if (!info.result || info.result.deleted) return null
  return { info: info.result as CopyInfo, doc: doc.result as string, chat: chat.result as string | undefined }
}

// Quitar solo la revisión leída y añadir la siguiente en una misma transacción.
// Si otra pestaña editó o eliminó la copia, el índice único aborta toda la escritura.
// commit explícito sin esperar lecturas para poder guardar también durante pagehide.
function write(db: IDBDatabase, id: string, previous: CopyInfo | undefined, info?: CopyInfo, doc?: string, chat?: string) {
  const tx = db.transaction(['info', 'data'], 'readwrite', { durability: 'strict' })
  const index = tx.objectStore('info')
  const data = tx.objectStore('data')
  try {
    if (previous) index.delete(previous.revision)
    index.add(info ?? { id, revision: newCopyId(), deleted: true })
    if (!info) {
      data.delete(id)
      data.delete('chat.' + id)
    } else {
      if (doc !== undefined) data.put(doc, id)
      if (chat !== undefined) data.put(chat, 'chat.' + id)
    }
    tx.commit()
  } catch (e) {
    tx.abort()
    throw e
  }
  return finished(tx)
}

export function saveCopy(db: IDBDatabase, id: string, name: string, doc?: string, chat?: string, previous?: CopyInfo) {
  const info: CopyInfo = {
    id, revision: newCopyId(), name, updated: Date.now(),
    docBytes: doc === undefined ? previous?.docBytes ?? 0 : new Blob([doc]).size,
    chatBytes: chat === undefined ? previous?.chatBytes ?? 0 : new Blob([chat]).size,
  }
  return { info, done: write(db, id, previous, info, doc, chat) }
}

export async function deleteCopy(info: CopyInfo) {
  await write(await openCopies(), info.id, info)
}

export async function migrateCopies() {
  const keys = Object.keys(localStorage).filter((k) => /^trazo\.doc\.[a-f0-9]{32}$/.test(k))
  let failed = false
  for (const key of keys) {
    const id = key.slice('trazo.doc.'.length)
    const chatKey = 'trazo.chat.' + id
    const raw = localStorage.getItem(key)
    const chat = localStorage.getItem(chatKey)
    if (!raw) continue
    try {
      const doc = JSON.parse(raw)
      if (doc?.format !== 'trazo' || !doc.nodes || !Array.isArray(doc.root)) throw new Error()
      if (chat !== null && !Array.isArray(JSON.parse(chat)?.sessions)) throw new Error()
      const db = await openCopies()
      const existing = await readCopy(db, id)
      if (!existing) await saveCopy(db, id, doc.name, raw, chat ?? undefined).done
      else if (existing.doc !== raw || existing.chat !== (chat ?? undefined)) throw new Error()
      if (localStorage.getItem(key) !== raw || localStorage.getItem(chatKey) !== chat) throw new Error()
      localStorage.removeItem(key)
      if (chat !== null) localStorage.removeItem(chatKey)
    } catch {
      if (localStorage.getItem(key) !== null) failed = true
    }
  }
  if (failed) alert('No se pudieron trasladar todas las copias. Se conservaron los datos anteriores. Cierra las demás pestañas de Trazo y vuelve a intentarlo.')
}

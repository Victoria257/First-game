const DB_NAME = 'avtotrenazher_custom_models_v1';
const STORE_NAME = 'models';
const LEGACY_ACTIVE_KEY = 'active_car_model';

export interface StoredCustomModel {
  id: string;
  name: string;
  blob: Blob;
  updatedAt: number;
}

function openModelDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
}

function slotStoreKey(id: string): string {
  return `garage_car_${id}`;
}

export async function saveGarageModelBlob(
  id: string,
  name: string,
  blob: Blob,
): Promise<void> {
  const db = await openModelDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: StoredCustomModel = {
        id,
        name,
        blob,
        updatedAt: Date.now(),
      };
      store.put(record, slotStoreKey(id));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to save model'));
      tx.onabort = () => reject(tx.error ?? new Error('Save aborted'));
    });
  } finally {
    db.close();
  }
}

export async function loadGarageModelBlob(id: string): Promise<StoredCustomModel | null> {
  try {
    const db = await openModelDb();
    try {
      return await new Promise<StoredCustomModel | null>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(slotStoreKey(id));
        req.onsuccess = () => {
          const val = req.result as Partial<StoredCustomModel> | undefined;
          if (val && val.blob instanceof Blob && val.name) {
            resolve({
              id: val.id || id,
              name: val.name,
              blob: val.blob,
              updatedAt: val.updatedAt || Date.now(),
            });
          } else {
            resolve(null);
          }
        };
        req.onerror = () => reject(req.error ?? new Error('Failed to read model'));
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function deleteGarageModelBlob(id: string): Promise<void> {
  try {
    const db = await openModelDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.delete(slotStoreKey(id));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Failed to delete model'));
      });
    } finally {
      db.close();
    }
  } catch {
    // Ignore storage cleanup errors
  }
}

export async function migrateLegacyCustomModel(): Promise<StoredCustomModel | null> {
  try {
    const db = await openModelDb();
    try {
      const legacy = await new Promise<Omit<StoredCustomModel, 'id'> | null>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(LEGACY_ACTIVE_KEY);
        req.onsuccess = () => {
          const val = req.result as { name?: string; blob?: Blob; updatedAt?: number } | undefined;
          if (val && val.blob instanceof Blob && val.name) {
            resolve({ name: val.name, blob: val.blob, updatedAt: val.updatedAt || Date.now() });
          } else {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      });
      if (!legacy) return null;

      const newId = `car_${Date.now()}`;
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put(
          { id: newId, name: legacy.name, blob: legacy.blob, updatedAt: legacy.updatedAt },
          slotStoreKey(newId),
        );
        store.delete(LEGACY_ACTIVE_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
      return { id: newId, ...legacy };
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

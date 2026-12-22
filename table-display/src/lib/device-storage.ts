// The pairing is kept in localStorage so the tablet goes straight back to its
// display after a reload, a reboot or the next day. Only the device token is
// stored here; no staff credential is ever persisted on the tablet.

const storageKey = "restora.tableDisplay.device";

export interface StoredDevice {
  deviceToken: string;
  tableId: string;
  tableLabel: string;
}

export function loadDevice(): StoredDevice | null {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<StoredDevice>;
    if (
      typeof value.deviceToken === "string" &&
      typeof value.tableId === "string" &&
      typeof value.tableLabel === "string"
    ) {
      return { deviceToken: value.deviceToken, tableId: value.tableId, tableLabel: value.tableLabel };
    }
  } catch {
    // Corrupt or unavailable storage is treated as "not paired".
  }
  return null;
}

export function saveDevice(device: StoredDevice) {
  localStorage.setItem(storageKey, JSON.stringify(device));
}

export function clearDevice() {
  localStorage.removeItem(storageKey);
}

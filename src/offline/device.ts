import AsyncStorage from "@react-native-async-storage/async-storage";

const DEVICE_KEY = "fieldops.deviceId.v1";

function createUuid(): string {
  const cryptoApi = globalThis.crypto as
    { randomUUID?: () => string } | undefined;
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

let cachedDeviceId: string | null = null;

export async function getDeviceId(): Promise<string> {
  if (cachedDeviceId) return cachedDeviceId;
  const stored = await AsyncStorage.getItem(DEVICE_KEY);
  if (stored) {
    cachedDeviceId = stored;
    return stored;
  }
  const created = createUuid();
  await AsyncStorage.setItem(DEVICE_KEY, created);
  cachedDeviceId = created;
  return created;
}

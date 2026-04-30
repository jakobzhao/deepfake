const ACK_KEY = "deepfake-geo:acknowledged";

export function hasAcknowledged(): boolean {
  try {
    return localStorage.getItem(ACK_KEY) === "1";
  } catch {
    return false;
  }
}

export function setAcknowledged(): void {
  localStorage.setItem(ACK_KEY, "1");
}

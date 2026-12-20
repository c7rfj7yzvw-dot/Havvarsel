export async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (res.status === 403) {
    throw new Error("MET Norway avviste forespørselen.");
  }
  if (res.status === 429) {
    throw new Error("MET Norway ber om lavere forespørselstakt. Prøv igjen om litt.");
  }
  if (!res.ok) {
    throw new Error(`Oppstrøms svarte med status ${res.status}.`);
  }
  return (await res.json()) as T;
}

export async function getText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Oppstrøms svarte med status ${res.status}.`);
  }
  return res.text();
}

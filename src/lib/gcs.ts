/**
 * Lightweight, zero-dependency Google Cloud Storage JSON API client.
 * Authenticates automatically on Cloud Run / GCE via the metadata server
 * (or uses GCS_ACCESS_TOKEN if explicitly provided for local testing).
 */

interface CachedToken {
  accessToken: string;
  expiresAt: number;
}

let cachedToken: CachedToken | null = null;

export function getConfiguredGcsBucket(): string | null {
  const bucket = process.env.GCS_BUCKET?.trim();
  return bucket || null;
}

async function getAccessToken(): Promise<string> {
  if (process.env.GCS_ACCESS_TOKEN?.trim()) {
    return process.env.GCS_ACCESS_TOKEN.trim();
  }

  const now = Date.now();
  if (cachedToken && cachedToken.expiresAt > now + 60_000) {
    return cachedToken.accessToken;
  }

  const res = await fetch(
    "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
    {
      headers: { "Metadata-Flavor": "Google" },
      cache: "no-store",
    }
  );

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(
      `Failed to obtain GCP service account token from metadata server (${res.status}): ${body.slice(0, 160)}`
    );
  }

  const data = (await res.json()) as {
    access_token: string;
    expires_in: number;
  };
  cachedToken = {
    accessToken: data.access_token,
    expiresAt: now + (data.expires_in || 3000) * 1000,
  };
  return data.access_token;
}

export async function gcsDownloadObject(
  bucket: string,
  objectName: string
): Promise<Buffer | null> {
  const token = await getAccessToken();
  const encoded = encodeURIComponent(objectName);
  const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(
    bucket
  )}/o/${encoded}?alt=media`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });

  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `GCS download failed for gs://${bucket}/${objectName} (${res.status}): ${text.slice(0, 200)}`
    );
  }

  const arr = await res.arrayBuffer();
  return Buffer.from(arr);
}

export async function gcsUploadObject(
  bucket: string,
  objectName: string,
  data: Buffer | string,
  contentType: string
): Promise<void> {
  const token = await getAccessToken();
  const url = `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(
    bucket
  )}/o?uploadType=media&name=${encodeURIComponent(objectName)}`;

  const payload =
    typeof data === "string"
      ? Buffer.from(data, "utf-8")
      : data;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": contentType || "application/octet-stream",
    },
    body: new Uint8Array(payload),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `GCS upload failed for gs://${bucket}/${objectName} (${res.status}): ${text.slice(0, 200)}`
    );
  }
}

export async function gcsDeleteObject(
  bucket: string,
  objectName: string
): Promise<void> {
  const token = await getAccessToken();
  const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(
    bucket
  )}/o/${encodeURIComponent(objectName)}`;

  const res = await fetch(url, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });

  if (res.status === 404) return;
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(
      `GCS delete failed for gs://${bucket}/${objectName} (${res.status}): ${text.slice(0, 200)}`
    );
  }
}

export async function checkGcsBucketAccess(
  bucket: string
): Promise<{ reachable: boolean; error?: string }> {
  try {
    const token = await getAccessToken();
    // Uses objects.list (included in least-privilege Storage Object User role)
    const url = `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(
      bucket
    )}/o?maxResults=1&fields=items/name`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      return {
        reachable: false,
        error: `Bucket check returned HTTP ${res.status}: ${text.slice(0, 140)}`,
      };
    }
    return { reachable: true };
  } catch (err) {
    return {
      reachable: false,
      error:
        err instanceof Error ? err.message : "Unable to reach Cloud Storage.",
    };
  }
}

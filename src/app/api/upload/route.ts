import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/session";

const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB compressed upload cap

export async function POST(req: Request) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!session.user.isActive) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = (await req.json().catch(() => null)) as {
    dataUrl?: string;
    folder?: string;
  } | null;

  const dataUrl = String(body?.dataUrl || "");
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    return NextResponse.json(
      { error: "Invalid image payload" },
      { status: 400 }
    );
  }

  const mime = match[1].toLowerCase();
  if (!ALLOWED_MIME.has(mime)) {
    return NextResponse.json(
      { error: "Unsupported image type. Use JPEG, PNG, or WebP." },
      { status: 400 }
    );
  }

  const buffer = Buffer.from(match[2], "base64");
  if (buffer.byteLength > MAX_UPLOAD_BYTES) {
    return NextResponse.json(
      { error: "Image exceeds 4 MB upload limit" },
      { status: 413 }
    );
  }

  const blobToken = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (!blobToken) {
    // Vercel Blob not configured locally — return validated data URL cleanly without touching local disk
    return NextResponse.json({ url: dataUrl, provider: "inline" });
  }

  const folder = String(body?.folder || "complaints").replace(/[^a-z0-9-_]/gi, "");
  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  const pathname = `campusone/${folder}/${crypto.randomUUID()}.${ext}`;

  const res = await fetch(
    `https://blob.vercel-storage.com/${pathname}`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${blobToken}`,
        "content-type": mime,
        "x-api-version": "7",
        "x-content-type": mime,
        "x-add-random-suffix": "1",
      },
      body: buffer,
    }
  );

  if (!res.ok) {
    // Graceful fallback if Vercel Blob rejects transiently
    return NextResponse.json({ url: dataUrl, provider: "inline-fallback" });
  }

  const uploaded = (await res.json()) as { url: string };
  return NextResponse.json({ url: uploaded.url, provider: "vercel-blob" });
}

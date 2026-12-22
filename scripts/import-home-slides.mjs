import "dotenv/config";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@libsql/client";

// Run once after the 0.1.3 migration, on the host that stores the uploads.
const directory = path.join(process.cwd(), process.env.UPLOADS_DIR || "uploads", "home-slides");
let files;
try {
  files = await readdir(directory, { withFileTypes: true });
} catch (error) {
  if (error.code !== "ENOENT") throw error;
  files = [];
}
const images = files.filter((file) => file.isFile() && /^[a-f0-9-]+\.(jpg|png|webp)$/.test(file.name))
  .map((file) => `/uploads/home-slides/${file.name}`).sort();
if (!images.length) {
  console.log("No earlier homepage images found.");
  process.exit(0);
}
if (process.env.NODE_ENV === "production" && !process.env.TURSO_DATABASE_URL) throw new Error("Set TURSO_DATABASE_URL before importing production images.");
const client = createClient({ url: process.env.TURSO_DATABASE_URL ?? "file:./local.db", authToken: process.env.TURSO_AUTH_TOKEN || undefined });
try {
  const transaction = await client.transaction("write");
  try {
    const result=await transaction.execute("SELECT p.url FROM home_photos h JOIN photos p ON p.id=h.photo_id");
    const existing=new Set(result.rows.map(row=>row.url));
    let added=0;
    for(const url of images){
      if(existing.has(url)) continue;
      await transaction.execute({sql:"INSERT INTO photos(url,created_at) VALUES(?,?) ON CONFLICT(url) DO NOTHING",args:[url,Date.now()]});
      await transaction.execute({sql:"INSERT INTO home_photos(photo_id,position,created_at) SELECT id,(SELECT coalesce(max(position),-1)+1 FROM home_photos),? FROM photos WHERE url=?",args:[Date.now(),url]});
      added++;
    }
    await transaction.commit();
    console.log(`Imported ${added} homepage images.`);
  } finally {
    transaction.close();
  }
} finally {
  client.close();
}

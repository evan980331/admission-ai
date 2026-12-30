import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
import pg from "pg";
import fs from "node:fs";
const { Client } = pg;
const c = new Client({ connectionString: process.env.DATABASE_URL });
await c.connect();
try {
  const sql = fs.readFileSync("D:/落點/create-view-115-116.sql", "utf8");
  await c.query(sql);
  console.log("視圖建立成功");
} finally {
  await c.end();
}

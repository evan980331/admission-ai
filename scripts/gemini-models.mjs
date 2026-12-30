/** List available Gemini models (research helper). Prints id + supported actions. */
import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";

dotenv.config({ path: ".env.local" });
dotenv.config();
if (!process.env.GEMINI_API_KEY) {
  console.error("missing GEMINI_API_KEY");
  process.exit(2);
}
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
const pager = await ai.models.list({ config: { pageSize: 50 } });
for await (const m of pager) {
  console.log(m.name, "|", (m.supportedActions ?? []).join(","));
}

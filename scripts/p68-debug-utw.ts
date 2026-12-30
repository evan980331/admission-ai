import https from "node:https";

async function main() {
  const url = "https://university-tw.ldkrsi.men/caac/008/008012";
  const data = await new Promise<string>((resolve, reject) => {
    https.get(url, (res) => {
      let d = "";
      res.on("data", (c: Buffer) => d += c);
      res.on("end", () => resolve(d));
    }).on("error", reject);
  });

  // Find all script tags
  const scriptMatches = data.match(/src="[^"]*"/g) || [];
  console.log("Scripts:", scriptMatches.slice(0, 20).join("\n"));

  // Find fetch/XHR endpoints
  const fetchMatches = data.match(/fetch\([^)]*\)/g) || [];
  console.log("Fetch calls:", fetchMatches.slice(0, 10).join("\n"));

  // Search for any JSON data in the page
  const jsonInPage = data.match(/\{[^{}]*"quota"[^{}]*\}/g) || [];
  console.log("JSON with quota:", jsonInPage.slice(0, 3).join("\n"));

  // Look for 114 screening data in the page
  const idx114 = data.indexOf("114");
  if (idx114 >= 0) {
    console.log("114 context:", data.substring(idx114, idx114 + 500));
  }
}

main().catch(console.error);

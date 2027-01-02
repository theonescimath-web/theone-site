// 공개 후기(승인된 것, 이름 가운데를 가린 것)를 접수 서버에서 읽어 js/reviews.json 으로 저장.
// GitHub 이 한 시간마다 돌림(.github/workflows/reviews.yml). 손으로 돌려도 됨. 읽지 못하거나 모양이 이상하면 파일을 그대로 두고 실패로 끝냄.
import { readFile, writeFile } from "node:fs/promises";
const site = await readFile("js/site.js", "utf8");
const url = site.match(/https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec/)?.[0];
if (!url) throw new Error("접수 서버 주소를 js/site.js 에서 찾지 못함");
const res = await fetch(url + "?action=reviews", { signal: AbortSignal.timeout(60000) });
if (!res.ok) throw new Error("http " + res.status);
const r = await res.json();
if (!r.ok || !Array.isArray(r.reviews)) throw new Error("후기 목록이 아님");
// 정해진 칸만 옮김 — 서버에 칸이 늘어도 공개 파일에 저절로 실리지 않게
const reviews = r.reviews.map(({ k, ps, n, g, hs, sj, st, x, d }) => ({ k, ps, n, g, hs, sj, st, x, d }));
if (reviews.some(v => typeof v.x !== "string" || typeof v.n !== "string")) throw new Error("후기 모양이 다름");
const next = JSON.stringify({ ok: true, reviews }) + "\n";
const prev = await readFile("js/reviews.json", "utf8").catch(() => "");
if (next === prev) console.log("바뀐 것 없음", reviews.length);
else { await writeFile("js/reviews.json", next); console.log("새로 씀", reviews.length); }

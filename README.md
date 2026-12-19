# RXMXVRAD · Premium Access Panel

หน้าเว็บ front-end (HTML/CSS/JS ล้วน ไม่ต้อง build) มี 4 ส่วน: หน้าใส่คีย์, แผงควบคุม 5 แท็บ (ESP / AIM / COMBAT / EXPLOIT / SKIN), หน้าต่าง Account (คีย์, วันหมดอายุ, เซิร์ฟเวอร์, ภาษา 8 ภาษา, สถานะ Happ) และหน้าสมัครสมาชิกด้วยโค้ดเชิญ (`register.html`)

## เปิดดู

- ดับเบิลคลิก `index.html` ได้เลย (โหมดเดโม)
- Cloudflare Turnstile จะไม่แสดงถ้าเปิดแบบไฟล์ ต้องรันผ่าน http เช่น `npx serve .` หรือ `python -m http.server` แล้วเปิด `http://localhost:...`
- คีย์ทดลองในโหมดเดโม: อะไรก็ได้ตามรูปแบบ `RXMX-XXXX-XXXX-XXXX` เช่น `RXMX-TEST-0000-43US`
- ในโหมดเดโม กด ADD TO HAPP แล้วสถานะจะเปลี่ยนเป็น CONNECTED ให้ดูหน้าตา

## รันพร้อม backend (โหมดใช้งานจริง)

`server.js` เป็นทั้งเว็บเซิร์ฟเวอร์และ API (Node.js ล้วน ไม่ต้อง `npm install`)

```bash
node server.js                      # เปิด http://localhost:8090 (ค่าเริ่มต้น)
PORT=9000 node server.js            # เปลี่ยนพอร์ต
node backend/cli.js add 30          # สร้างคีย์อายุ 30 วัน (คีย์เริ่มต้นมี RXMX-TEST-0000-43US)
node backend/cli.js add 7 --note "เพื่อน"
node backend/cli.js list            # ดูคีย์ทั้งหมด (แสดงแบบ masked)
node backend/cli.js extend <key> 30 # ต่ออายุ
node backend/cli.js revoke <key>    # เพิกถอนคีย์ + เตะ session
node backend/cli.js remove <key>    # ลบคีย์ออกจากฐานข้อมูล

# จัดการทีมงาน (owner / admin / reseller) — ใช้ได้ดีตอนหยุดเซิร์ฟเวอร์
node backend/cli.js staff list
node backend/cli.js staff add dealer01 'password123' reseller --note "ตัวแทนโซนใต้" --credits 50 --email dealer01@example.com
node backend/cli.js staff passwd dealer01 'newpassword'
node backend/cli.js staff role dealer01 admin
node backend/cli.js staff credits dealer01 50 --note "เติมยอดขาย"
node backend/cli.js staff credits dealer01 -10 --note "หักค่าคีย์"
node backend/cli.js staff disable dealer01
node backend/cli.js staff enable dealer01
node backend/cli.js staff remove dealer01

# โค้ดเชิญสำหรับให้สมาชิกสมัครเอง (owner สร้างเท่านั้น)
node backend/cli.js invite create reseller --credits 20 --uses 1 --days 7 --note "รอบ ธ.ค."
node backend/cli.js invite create admin --credits 100 --uses 1 --days 3
node backend/cli.js invite list
node backend/cli.js invite disable <masked|id|code>
node backend/cli.js invite enable <masked|id|code>
node backend/cli.js invite remove <masked|id|code>
```

> CLI เขียนไฟล์ `backend/data/db.json` ตรงๆ ถ้าเซิร์ฟเวอร์รันอยู่ให้ restart หลังใช้ CLI เพื่อโหลดข้อมูลใหม่ (หรือใช้แผง `/admin.html` แทนซึ่งอัปเดตทันที)

- `js/config.js` ตั้ง `API_BASE` เป็น origin เดียวกันอัตโนมัติเมื่อเปิดผ่าน http/https (เปิดไฟล์ตรงๆ จะยังเป็นโหมดเดโม)
- ข้อมูลเก็บที่ `backend/data/db.json` (เก็บ hash ของคีย์/token ไม่เก็บคีย์Plaintext) — สำรองไฟล์นี้ไว้ได้
- ตัวแปร env ที่ใช้ได้:
  - `PORT` (ค่าเริ่มต้น `8090`), `HOST` (`0.0.0.0`)
  - `TURNSTILE_SECRET` — secret key ของ Cloudflare Turnstile; ถ้าไม่ตั้งจะข้ามการตรวจ captcha ฝั่ง server (โหมด dev) ถ้าตั้งจะตรวจกับ `siteverify` ทุกครั้ง
  - `REQUIRE_TURNSTILE=0` — ปิดการตรวจ captcha
  - `PUBLIC_BASE_URL` — URL สาธารณะของ backend (เช่น `https://api.example.com`) ใช้สร้างลิงก์ใน `/api/config`
  - `HAPP_LINK_TEMPLATE` — เทมเพลต deep link ของ Happ (ค่าเริ่มต้น `happ://add/{encoded}`) รองรับ `{encoded}`, `{url}`, `{server}`, `{token}`, `{country}` (รหัสประเทศตัวพิมพ์เล็ก) และ `{countryUpper}`
  - `ADMIN_USERNAME` — ชื่อบัญชี owner เริ่มต้นที่สร้างเมื่อยังไม่มีทีมงาน (ค่าเริ่มต้น `owner`)
  - `ADMIN_PASSWORD` — รหัสผ่าน owner เริ่มต้น (ค่าเริ่มต้น `rxmx-admin` ควรเปลี่ยนก่อนใช้งานจริง)
  - `ADMIN_SESSION_TTL` — อายุเซสชันทีมงานหน่วยมิลลิวินาที (ค่าเริ่มต้น 12 ชั่วโมง)
  - `DATA_FILE`, `SEED_KEY`, `SEED_DAYS`
  - `TRUST_PROXY` — เปิดอ่าน `X-Forwarded-For` / `X-Forwarded-Proto` / `X-Forwarded-Host` เฉพาะเมื่อเชื่อ reverse proxy จริง: `loopback` (เฉพาะ 127.0.0.1), `1`/`all` (ทุก peer — ไม่แนะนำถ้าเปิดตรง), หรือรายการ IP เช่น `127.0.0.1,10.0.0.5`; ถ้าไม่ตั้งจะใช้ IP และ Host จาก connection โดยตรงเท่านั้น กันการปลอม IP หลอก rate limit/audit log
- ฟีเจอร์ในแผงจะถูกบันทึกแยกตามคีย์ผ่าน `POST /api/feature` แล้วซิงก์กับเซิร์ฟเวอร์ผ่าน `GET /api/features` / `POST /api/features/reset` (มีตัวบอก SAVED ในแผง) และ `/api/status` จะรายงาน `connected`/`happUsed` หลังเรียก `/api/config`
- แต่ละเซิร์ฟเวอร์ใน `js/config.js` มีฟิลด์ `country` (เช่น `de`, `in`, `sg`) — ค่านี้จะถูกส่งไปกับ config ทุกทาง: `/api/config` ตอบ `country`, ลิงก์ subscription มี `&country=...` และไฟล์โปรไฟล์ (`/api/subscription/...`) มีบรรทัด `country=...` ให้ Happ/มอดอ่าน; ถ้าไม่ระบุ `country` ระบบจะใช้ `flag` แทน
- แผงควบคุมมี 5 แท็บ (ESP / AIM / COMBAT / EXPLOIT / SKIN): AIM มีโซน TARGET %, trigger bot, humanize/smooth X-Y, accuracy/miss, visibility check, target filter, switch/reset delay, เส้นเล็ง/ไฮไลต์เป้า และ skeleton; แท็บอื่นมีตัวเลือก ESP/COMBAT/EXPLOIT/SKIN เพิ่ม;
  ทั้งแผงมีช่องค้นหาฟีเจอร์, ปักหมุดรายการโปรด, tooltip, ล็อก/ปิดรายการที่ขัดแย้งอัตโนมัติ, พรีเซ็ต Legit/Balanced/Rage, undo/redo + ประวัติการแก้ไข, ตั้งคีย์ลัด (hotkey) และคิวบันทึกค่าที่ลากสไลเดอร์
- วิเคราะห์ `dump.cs` และแมปกับฟีเจอร์ในแผงดูที่ `docs/DUMP_ANALYSIS.md`

## Deploy บน Railway

โปรเจกต์มี `package.json`, `railway.json` และ `railway-start.js` เตรียมไว้แล้ว (ไม่ต้อง `npm install` เพราะใช้แค่ built-in modules ของ Node 22)

1. สร้างโปรเจกต์ใน Railway แล้ว deploy โค้ด (ผ่าน GitHub repo — `db.json` ถูก ignore ไว้แล้ว จึงเป็น public หรือ private ก็ได้ — หรือใช้ CLI: `railway login` → `railway init` → `railway up`)
2. เพิ่ม **Volume** ใน Service แล้ว mount ที่ path **`/data`** (จำเป็นมาก — ถ้าไม่มี ข้อมูล `db.json` จะหายทุกครั้งที่ deploy/restart)
3. ตั้ง Environment Variables ใน Railway:
   - `DATA_FILE=/data/db.json`
   - `TRUST_PROXY=1` (ให้อ่าน IP จริงจาก Railway edge proxy; โค้ดเลือก hop ขวาสุดของ `X-Forwarded-For` กัน client ปลอมค่า)
   - `PUBLIC_BASE_URL=https://<โดเมน>.up.railway.app` (โดเมนที่ได้จาก Settings → Networking → Generate Domain ใช้สร้างลิงก์/QR สมัครสมาชิก)
   - `ADMIN_USERNAME`, `ADMIN_PASSWORD` (รหัสผ่าน owner สำหรับฐานข้อมูลใหม่ — ห้ามใช้ค่าเริ่มต้น)
   - `SEED_KEY`, `SEED_DAYS` (คีย์เริ่มต้นที่จะสร้างให้อัตโนมัติเมื่อฐานข้อมูลยังไม่มีคีย์)
   - `TURNSTILE_SECRET=<secret>` และเปลี่ยน sitekey ใน `js/config.js` เป็นของจริงก่อนเปิดสาธารณะ (ถ้าไม่ตั้งจะเป็นโหมด dev-bypass)
4. ฐานข้อมูลเริ่มต้น:
   - **เริ่มใหม่ทั้งหมด (แนะนำสำหรับ repo สาธารณะ):** ไม่ต้องทำอะไร `railway-start.js` จะเห็นว่า `/data/db.json` ยังไม่มี แล้วให้ `server.js` สร้างฐานข้อมูลใหม่พร้อม owner จาก `ADMIN_USERNAME`/`ADMIN_PASSWORD` และคีย์จาก `SEED_KEY` ให้เอง
   - **ย้ายข้อมูลเดิม (คีย์/ทีมงาน/โค้ดเชิญเดิม):** อัปโหลดสำเนา `backend/data/db.json` ไปไว้ที่ `/data/db.json` บน volume ก่อนเปิดเซิร์ฟเวอร์ (หรือจะเก็บ `db.json` ไว้ใน deploy ส่วนตัวก็ได้ แต่ควรเป็น repo แบบ **private** เท่านั้น) — ถ้ามีไฟล์อยู่แล้ว `railway-start.js` จะใช้ไฟล์นั้นต่อทันที
   - ไฟล์ `backend/data/db.json` ถูกใส่ไว้ใน `.gitignore` แล้ว เพราะมี hash รหัสผ่าน/คีย์/อีเมลทีมงาน ไม่ควรขึ้น GitHub
5. Healthcheck คือ `GET /api/health`, start command คือ `node railway-start.js` (ตั้งไว้ใน `railway.json` แล้ว — ถ้าใช้ dashboard ให้ตั้ง Start Command เป็น `node railway-start.js`)

> Railway ไม่มี free tier ถาวรแล้ว: บัญชีใหม่อาจได้ trial credit และหลังหมดต้องใช้แผน Hobby (มีค่าใช้จ่ายรายเดือน + ค่า volume ตามการใช้งานจริง)

## แผงสร้างคีย์ (Admin Console)

เปิดที่ **`http://localhost:8090/admin.html`** (หรือ `/admin`) — ธีมเดียวกับหน้าเว็บหลัก รองรับ 3 สิทธิ์

- บัญชี owner แรกสุดถูกสร้างอัตโนมัติเมื่อฐานข้อมูลยังไม่มีทีมงาน: username `owner` (ปรับได้ด้วย `ADMIN_USERNAME`) และรหัสผ่าน `ADMIN_PASSWORD` (ค่าเริ่มต้น `rxmx-admin` — ควรเปลี่ยนก่อนใช้งานจริง)
- ล็อกอินแผงได้ด้วย **ชื่อผู้ใช้หรืออีเมล** + รหัสผ่าน (ถ้าบัญชีนั้นมีอีเมลบันทึกไว้)
- เปลี่ยนรหัสผ่าน owner ได้ 3 ทาง: ตั้ง `ADMIN_PASSWORD` ตอนรันครั้งแรก, ใช้เมนู "ตั้งรหัสใหม่" ในแผงหลังล็อกอิน, หรือ `node backend/cli.js staff passwd owner 'รหัสใหม่'`
- ทีมงานทุกบัญชีเก็บรหัสผ่านแบบ scrypt hash ใน `backend/data/db.json` — ไม่มีรหัสผ่าน plaintext

| สิทธิ์ (role) | ดูภาพรวม | จัดการคีย์ | จัดการทีมงาน | เครดิต |
|---|---|---|---|---|
| `owner` | ทุกคีย์ | สร้าง/ต่ออายุ/เพิกถอน/คืนสิทธิ์/ลบได้ทุกคีย์ | เพิ่ม/แก้สิทธิ์/ตั้งรหัสใหม่/ระงับ/ลบ owner·admin·reseller | เติม/หักเครดิตให้ทุกบัญชี, สร้างคีย์โดยไม่หักเครดิต |
| `admin` | ทุกคีย์ | สร้าง/ต่ออายุ/เพิกถอน/คืนสิทธิ์/ลบได้ทุกคีย์ | ไม่ได้ (ไม่เห็นหน้าทีมงาน / API ตอบ 403) | สร้าง/ต่ออายุคีย์โดยไม่หักเครดิต |
| `reseller` | เฉพาะคีย์ที่ตัวเองสร้าง | สร้างคีย์ของตัวเอง + ต่ออายุ/เพิกถอน/คืนสิทธิ์/ลบเฉพาะคีย์ตัวเอง | ไม่ได้ (เห็นเฉพาะคีย์ตัวเอง) | ใช้เครดิตคงเหลือสร้าง/ต่ออายุคีย์ตามแพ็กเกจ |

### แพ็กเกจเครดิต

| แพ็กเกจ | อายุคีย์ | เครดิต |
|---|---|---|
| `6h` | 6 ชั่วโมง | 1 |
| `12h` | 12 ชั่วโมง | 2 |
| `1d` | 1 วัน | 4 |
| `3d` | 3 วัน | 6 |
| `7d` | 7 วัน | 8 |
| `15d` | 15 วัน | 12 |
| `30d` | 30 วัน | 16 |
| `9999d` | 9999 วัน | 25 |

- `reseller` ต้องมีเครดิตพอสำหรับแพ็กเกจที่เลือก (ราคา × จำนวนคีย์) — ถ้าไม่พอ API ตอบ **402** `{ message: 'insufficient_credits', required, balance }` และหน้าแผงจะแจ้งเตือนก่อนส่งคำขอ
- `owner`/`admin` สร้างและต่ออายุคีย์ได้ไม่จำกัดโดยไม่หักเครดิต
- เครดิตถูกหักตอนสร้างคีย์และตอนต่ออายุเท่านั้น — เพิกถอน/ลบ/คืนสิทธิ์ไม่คืนเครดิต
- owner เติม/หักเครดิตได้จากตารางทีมงาน (ปุ่ม "จัดการเครดิต") หรือ CLI `staff credits`; ทุกครั้งบันทึกใน `creditHistory` พร้อมยอดคงเหลือ

- owner เพิ่มบัญชีทีมงานได้จากหน้าแผง (ชื่อผู้ใช้ a-z 0-9 _ . - ยาว 3–24 ตัว, รหัสผ่าน 6 ตัวขึ้นไป, เลือก role, กำหนดเครดิตเริ่มต้นได้) และเปลี่ยน role รายคนได้จากตารางทีมงาน — สิทธิ์ใหม่มีผลทันทีกับคำขอถัดไป
- owner สร้าง **โค้ดเชิญ** ให้สมาชิกสมัครเองได้ที่ส่วน "โค้ดสมัครสมาชิก" ในแผง (ดูหัวข้อถัดไป) — ไม่ต้องสร้างบัญชีให้เองทีละคน
- ระบบกันการล็อกตัวเองออก: owner คนสุดท้ายจะถูกถูกลดสิทธิ์/ระงับ/ลบไม่ได้, ระงับ/ลบบัญชีตัวเองไม่ได้, และการระงับ/ตั้งรหัสใหม่จะตัดเซสชันของผู้ใช้ทันที
- คีย์ทุกคีย์บันทึก `createdBy` (บัญชีที่สร้าง) — reseller เห็น/จัดการได้เฉพาะคีย์ของตัวเอง ส่วน owner/admin เห็นทุกคีย์พร้อมคอลัมน์ "สร้างโดย"
- สร้างคีย์ได้ทีละ 1–50 คีย์ เลือกแพ็กเกจ 6 ชม. / 12 ชม. / 1 / 3 / 7 / 15 / 30 / 9999 วัน, ใส่โน้ต, ตั้งคีย์เองได้ (ใช้ได้เมื่อสร้าง 1 คีย์)
- คีย์เต็มจะแสดงครั้งเดียวหลังสร้าง (ฐานข้อมูลเก็บเฉพาะ hash) — คัดลอกทีละคีย์หรือคัดลอกทั้งหมดได้
- ค้นหา/กรอง/เรียงลำดับคีย์ (ล่าสุด, เก่าสุด, หมดอายุ, สถานะ, โน้ต), เลือกหลายคีย์เพื่อต่ออายุ/เพิกถอน/คืนสิทธิ์/ลบพร้อมกัน, ส่งออกรายการคีย์เป็น CSV
- คลิก **รายละเอียด** ของคีย์เพื่อดูข้อมูลคีย์ ฟีเจอร์ที่เปิดใช้ และรายการเซสชันออนไลน์ พร้อมปุ่มตัดเซสชันรายตัวหรือทั้งหมด
- ดูภาพรวมคีย์/เซสชัน/เซิร์ฟเวอร์ (ตัวเลขตามขอบเขตสิทธิ์), กราฟแนวโน้มย้อนหลัง (owner), แผงเครดิต/ประวัติเครดิต และส่งออกประวัติเครดิตเป็น CSV
- owner/ admin ตั้ง **ประกาศแบนเนอร์** ให้ผู้ใช้เห็นในแผงควบคุม (ระดับ info/success/warn/danger, ตั้งวันหมดอายุได้) — reseller ตั้งไม่ได้
- owner ดู **คำขอเติมเครดิต** จาก reseller และอนุมัติ/ปฏิเสธ; reseller ส่งคำขอและดูสถานะของตัวเองได้
- owner ดู **บันทึกการใช้งาน (Audit Log)** พร้อมตัวกรอง action/actor/คำค้น, ส่งออก CSV และดาวน์โหลดสำเนา `db.json` (สำรองข้อมูล) จากหัวแผง
- ลิงก์สมัครสมาชิกของโค้ดเชิญแสดงพร้อม QR Code (สร้างในเบราว์เซอร์ด้วย `js/qrcode.js`) ให้คัดลอกหรือดาวน์โหลดได้
- ฐานข้อมูลเพิ่ม `auditLog` (เก็บสูงสุด 5,000 รายการ), `overviewHistory` (จุดภาพรวมย้อนหลังสำหรับกราฟ), `creditRequests` และ `announcement` โดยโหลดไฟล์เดิมขึ้นมาใช้ต่ออัตโนมัติ
- เซสชันทีมงานเก็บในหน่วยความจำ (รีสตาร์ตเซิร์ฟเวอร์แล้วต้องล็อกอินใหม่) และมีการจำกัดจำนวนครั้งที่ล็อกอินผิด (8 ครั้ง / 10 นาที ต่อ IP)
- ป้องกันการเรียก API ผิดสิทธิ์: ทุก endpoint ใต้ `/api/admin/*` (ยกเว้น login/logout) ต้องส่ง `Authorization: Bearer <staff token>` และถูกตรวจสิทธิ์ที่เซิร์ฟเวอร์ทุกครั้ง

## สมัครสมาชิกด้วยโค้ดเชิญ (Self-service)

owner ไม่ต้องสร้างบัญชีให้สมาชิกเอง — สร้าง "โค้ดเชิญ" แล้วให้สมาชิกกรอกเองที่ **`http://localhost:8090/register.html`** (หรือ `/register`)

1. owner ล็อกอินแผง → ส่วน **โค้ดสมัครสมาชิก** → เลือก role ที่จะให้ (`admin` หรือ `reseller`), เครดิตเริ่มต้น, จำนวนครั้งที่ใช้ได้, อายุโค้ด (วัน; `0` = ไม่หมดอายุ) และโน้ต
2. กด **สร้างโค้ดสมัคร** — โค้ดเต็มจะแสดง **ครั้งเดียว** พร้อมลิงก์สมัครเต็มรูปแบบ (`register.html?invite=...`), ปุ่มคัดลอก และ QR Code สำหรับส่งต่อ (ฐานข้อมูลเก็บเฉพาะ hash จึงดูย้อนหลังไม่ได้) รูปแบบ `JOIN-XXXX-XXXX`
3. ส่งโค้ดให้ผู้สมัคร → เขากรอกชื่อผู้ใช้ (a-z 0-9 _ . - ยาว 3–24), อีเมล, รหัสผ่าน (6 ตัวขึ้นไป) และโค้ด
4. ระบบสร้างบัญชีตาม role/เครดิตของโค้ด บันทึกประวัติเครดิตเริ่มต้น และ **ล็อกอินให้อัตโนมัติ** เข้าแผงทันที
5. owner ปิดใช้/เปิดใช้/ลบโค้ดได้จากตาราง — โค้ดที่ปิด หมดอายุ หรือใช้ครบจำนวนจะสมัครไม่ได้

- ล็อกอินได้ทั้ง **ชื่อผู้ใช้หรืออีเมล** + รหัสผ่าน (อีเมลต้องไม่ซ้ำกันในระบบ)
- โค้ดเชิญตั้ง role เป็น `owner` ไม่ได้ (owner สร้างได้จากหน้าทีมงานหรือ CLI เท่านั้น)
- ปิดรับสมัครชั่วคราวได้โดยปิดใช้โค้ดทั้งหมด — ไม่มีช่องทางสมัครอื่นนอกจากการมีโค้ด
- จำกัดการลองสมัครผิด 10 ครั้ง / 15 นาที ต่อ IP (`429 too_many_attempts`)
- CLI: `staff add` ยังใช้สร้างบัญชีเองแบบไม่ต้องใช้โค้ดได้ตามเดิม และ `invite create/list/disable/enable/remove` จัดการโค้ดจาก terminal

## แก้อะไรที่ไหน

| อยากแก้ | ไฟล์ |
|---|---|
| ชื่อแบรนด์, รูปแบบคีย์, เซิร์ฟเวอร์, ลิงก์ Happ, sitekey, ต่อ backend | `js/config.js` |
| รายการเมนูในแต่ละแท็บ (ชื่อ, ไอคอน, ป้าย RISK — รองรับชนิด `row`, `grid`, `select`, `range` เช่น `visual: 'skeleton'` ในแท็บ AIM) | `js/features.js` |
| ช่วงโซน HEAD/NECK/BODY ของ AIM TARGET และตำแหน่งเส้นเล็งบนโครงกระดูก | `AIM_ZONES` / `aimY()` ใน `js/app.js` |
| ข้อความแต่ละภาษา | `js/i18n.js` |
| สีธีม (ม่วง-น้ำเงิน) | `css/style.css` ตัวแปร `--a1 --a2 --a3` ด้านบนสุด |
| โลโก้ | `assets/logo.png` (หน้า login), `assets/logo-160.png` (หัวแผง), `assets/favicon.png` |

## ต่อ backend

ใส่ `API_BASE` ใน `js/config.js` แล้ว backend ต้องมี endpoint ตามนี้ (JSON ทั้งหมด, ส่ง `Authorization: Bearer <token>` หลัง login):

| Method | Path | Body / Query | ตอบกลับ |
|---|---|---|---|
| POST | `/api/login` | `{ key, captcha }` | `{ token, expiresAt, happUsed }` (expiresAt เป็น ms) |
| GET | `/api/status` | | `{ connected, happUsed, expiresAt }` (ตอบ 401 เมื่อคีย์หมดอายุ) |
| POST | `/api/feature` | `{ id, value }` (bool / string ตาม options / number สำหรับ range) | `{ ok: true, id, value }` |
| GET | `/api/features` | | `{ features }` ค่าที่มีผลทั้งหมดของคีย์ (ค่าเริ่มต้น + ที่บันทึกไว้) |
| POST | `/api/features/reset` | `{ tab? }` (ไม่ส่ง = ทุกแท็บ) | `{ ok: true, features }` |
| POST | `/api/server` | `{ id }` | `{ ok: true }` |
| GET | `/api/announcement` | | `{ announcement }` (null ถ้าไม่มี/ปิด/หมดอายุ) |
| GET | `/api/config?server=<id>` | | `{ url, happLink, server, country }` (`country` เป็นรหัสประเทศ ISO 2 ตัวพิมพ์เล็กของเซิร์ฟเวอร์ เช่น `de` / `in` / `sg`) |
| POST | `/api/logout` | | `{ ok: true }` |

หน้าเว็บเรียก `/api/status` ทุก 6 วินาทีเพื่ออัปเดตสถานะเชื่อมต่อ

### สมัครสมาชิก (public)

| Method | Path | Body | ตอบกลับ |
|---|---|---|---|
| POST | `/api/register` | `{ username, email, password, code }` | `{ ok: true, token, expiresAt, staff, permissions }` |

ต้องมีโค้ดเชิญที่ยังใช้งานได้จาก owner · ผิดพลาดได้ `invalid_username`, `invalid_email`, `weak_password`, `invalid_invite`, `invite_disabled`, `invite_expired`, `invite_used`, `username_exists`, `email_exists`, `too_many_attempts`

### Admin API (ใช้โดย `/admin.html`)

| Method | Path | Body | สิทธิ์ | ตอบกลับ |
|---|---|---|---|---|
| POST | `/api/admin/login` | `{ username, password }` | ทุกคน | `{ token, expiresAt, staff, permissions }` |
| POST | `/api/admin/logout` | | ทุกคน | `{ ok: true }` |
| GET | `/api/admin/me` | | ทุก role | `{ staff, permissions, defaultPasswordActive, sessionExpiresAt }` |
| POST | `/api/admin/me/password` | `{ currentPassword, newPassword }` | ทุก role | `{ ok: true, removedSessions }` (เปลี่ยนรหัสของตัวเอง, ตัดเซสชันอื่น) |
| GET | `/api/admin/overview` | | ทุก role (ขอบเขตตาม role) | `{ overview, servers, defaultServer, staff, permissions, sessionExpiresAt }` |
| GET | `/api/admin/keys` | | ทุก role (reseller เฉพาะคีย์ตัวเอง) | `{ keys, overview, overviewHistory?, servers, defaultServer, staff, permissions, plans, creditHistory, announcement, creditRequests, sessionExpiresAt, staffAccounts?, roles?, invites?, inviteRoles?, inviteLimits? }` |
| POST | `/api/admin/keys` | `{ plan, count?, note?, customKey? }` (owner/admin ใช้ `days` แทนได้) | ทุก role (บันทึก `createdBy` = ผู้สร้าง) | `{ ok: true, keys: [{ id, key, masked, days, planId, expiresAt, createdBy, ... }], plan, creditsSpent, creditBalance }` |
| POST | `/api/admin/keys/extend` | `{ id, plan }` (owner/admin ใช้ `days` แทนได้) | เจ้าของคีย์ หรือ owner/admin | `{ ok: true, days, plan, creditsSpent, creditBalance, key }` |
| POST | `/api/admin/keys/revoke` | `{ id }` | เจ้าของคีย์ หรือ owner/admin | `{ ok: true, removedSessions, key }` |
| POST | `/api/admin/keys/unrevoke` | `{ id }` | เจ้าของคีย์ หรือ owner/admin | `{ ok: true, key }` |
| POST | `/api/admin/keys/remove` | `{ id }` | เจ้าของคีย์ หรือ owner/admin | `{ ok: true, removedSessions }` |
| GET | `/api/admin/keys/detail?id=` | | เจ้าของคีย์ หรือ owner/admin | `{ key, sessions: [{ id, createdAt, expiresAt }], features }` |
| POST | `/api/admin/keys/kill-sessions` | `{ id, sessionId? }` (ไม่ส่ง sessionId = ตัดทั้งหมด) | เจ้าของคีย์ หรือ owner/admin | `{ ok: true, removedSessions, key, sessions }` |
| POST | `/api/admin/keys/bulk` | `{ action, ids, plan? }` action = `extend`/`revoke`/`unrevoke`/`remove` (สูงสุด 200 คีย์) | เจ้าของคีย์ หรือ owner/admin (reseller หักเครดิตตามแพ็กเกจ) | `{ ok: true, action, processed, failed, removedSessions, creditsSpent, creditBalance }` |
| GET | `/api/admin/keys.csv` | | ทุก role (ขอบเขตตาม role) | ไฟล์ CSV รายการคีย์ (`Content-Disposition: attachment`) |
| GET | `/api/admin/credits.csv` | | ทุก role (ขอบเขตตาม role) | ไฟล์ CSV ประวัติเครดิต |
| GET | `/api/admin/audit` | `?action=&actor=&q=&limit=` | owner | `{ audit: [{ id, at, actor, role, action, target, detail, ip }] }` |
| GET | `/api/admin/audit.csv` | `?action=&actor=&q=&limit=` | owner | ไฟล์ CSV audit log |
| GET | `/api/admin/backup` | | owner | ดาวน์โหลดสำเนา `db.json` (`application/json`, no-store) |
| GET | `/api/admin/announcement` | | owner/admin | `{ announcement }` |
| POST | `/api/admin/announcement` | `{ message, level?, active?, expiresAt? }` (message ว่าง = ลบประกาศ) | owner/admin | `{ ok: true, announcement }` |
| GET | `/api/admin/credit-requests` | | reseller (ของตัวเอง) / owner (ทั้งหมด) | `{ creditRequests: [{ id, username, amount, note, status, createdAt, reviewedAt, reviewedBy, reviewNote }] }` |
| POST | `/api/admin/credit-requests` | `{ amount, note? }` | reseller | `{ ok: true, request }` (รอดำเนินการสูงสุด 5 รายการ) |
| POST | `/api/admin/credit-requests/approve` | `{ id, note? }` | owner | `{ ok: true, request }` (เติมเครดิตทันที) |
| POST | `/api/admin/credit-requests/reject` | `{ id, note? }` | owner | `{ ok: true, request }` |
| GET | `/api/admin/staff` | | owner | `{ staffAccounts, roles, ... }` |
| POST | `/api/admin/staff` | `{ username, email?, password, role, credits?, note? }` | owner | `{ ok: true, staff }` |
| POST | `/api/admin/staff/update` | `{ id, role?, disabled?, note? }` | owner | `{ ok: true, removedSessions, staff }` |
| POST | `/api/admin/staff/password` | `{ id, password }` | owner | `{ ok: true, removedSessions, staff }` |
| POST | `/api/admin/staff/credits` | `{ id, delta, note? }` (delta บวก = เติม, ลบ = หัก) | owner | `{ ok: true, staff, entry, balance }` |
| POST | `/api/admin/staff/remove` | `{ id }` | owner | `{ ok: true, removedSessions, keysKept }` |
| GET | `/api/admin/invites` | | owner | `{ invites, inviteRoles, inviteLimits, ... }` |
| POST | `/api/admin/invites` | `{ role, credits?, uses?, expiresInDays?, note? }` | owner | `{ ok: true, invite, registerUrl, shareUrl }` (มี `code` เต็มครั้งเดียว) |
| POST | `/api/admin/invites/disable` | `{ id }` | owner | `{ ok: true, invite }` |
| POST | `/api/admin/invites/enable` | `{ id }` | owner | `{ ok: true, invite }` |
| POST | `/api/admin/invites/remove` | `{ id }` | owner | `{ ok: true }` |

ต้องส่ง `Authorization: Bearer <staff token>` ทุก endpoint ยกเว้น login/logout · `reseller` เข้าถึงคีย์ของคนอื่นจะได้ 404 `key_not_found`, เรียก `/api/admin/staff*`, `/api/admin/audit*`, `/api/admin/backup`, `/api/admin/credit-requests/approve|reject` จะได้ 403 `forbidden` · reseller ควรส่ง `plan` เท่านั้น (ถ้าส่ง `days` ต้องตรงกับแพ็กเกจพอดี) และถ้าเครดิตไม่พอจะได้ 402 `insufficient_credits` · owner/admin สร้าง/ต่ออายุฟรี · ดูรายละเอียดการใช้งานในส่วนแผงสร้างคีย์ด้านบน

## Turnstile

- ค่าเริ่มต้นใน `config.js` เป็น test sitekey ของ Cloudflare (`1x00000000000000000000AA`) ผ่านทุกครั้ง ให้เปลี่ยนเป็น sitekey ของโดเมนคุณ
- การเช็กฝั่งหน้าเว็บกันได้แค่คนทั่วไป ต้องเอา `captcha` token ที่ส่งมากับ `/api/login` ไปตรวจที่ `https://challenges.cloudflare.com/turnstile/v0/siteverify` ด้วย secret key ฝั่ง server ทุกครั้ง

## ไลเซนส์ของไฟล์ที่ใส่มาด้วย

- ฟอนต์ Chakra Petch, JetBrains Mono: SIL Open Font License
- ไอคอน Lucide: ISC License
- QR Code Generator for JavaScript (`js/qrcode.js`, qrcode-generator): MIT License

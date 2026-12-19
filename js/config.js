/* =========================================================
   RXM X VRAD — ตั้งค่าหลักของโปรเจกต์ (แก้ไฟล์นี้ไฟล์เดียวพอ)
   ========================================================= */
window.RXM_CONFIG = {
  /* ชื่อแบรนด์ที่แสดงบนหน้า */
  BRAND: { left: 'RXM', mid: 'X', right: 'VRAD', tagline: 'PREMIUM ACCESS PANEL' },

  /* รูปแบบคีย์ (ใช้ตรวจในโหมดเดโมเท่านั้น ของจริงให้ backend ตรวจ) */
  KEY_PREFIX: 'RXMX',
  KEY_PLACEHOLDER: 'RXMX-XXXX-XXXX-XXXX',
  KEY_PATTERN: /^RXMX(-[A-Z0-9]{4}){3}$/,

  /* ''  = โหมดเดโม (ไม่ต่อ backend ใส่คีย์ตามรูปแบบอะไรก็ได้ เช่น RXMX-TEST-0000-43US)
     'https://api.yourdomain.com' = ต่อ backend จริง (ดู endpoint ใน README.md)
     ค่าเริ่มต้นด้านล่าง: ถ้าเปิดผ่าน http/https จะต่อ backend ที่ origin เดียวกัน
     (รันด้วย `node server.js`) ส่วนเปิดแบบไฟล์ (file://) จะเป็นโหมดเดโม */
  API_BASE: (typeof location !== 'undefined' && /^https?:$/.test(location.protocol)) ? location.origin : '',

  /* Cloudflare Turnstile
     ค่าเริ่มต้นเป็น test key ของ Cloudflare (ผ่านทุกครั้ง) ให้เปลี่ยนเป็น sitekey ของคุณ
     ใส่ '' ถ้าไม่ต้องการ captcha */
  TURNSTILE_SITEKEY: '1x00000000000000000000AA',
  REQUIRE_TURNSTILE: true,

  /* ลิงก์ปุ่ม "DON'T HAVE HAPP?" */
  HAPP_DOWNLOAD_URL: '#',

  /* ภาษาเริ่มต้น: en, ar, th, hi, bn, id, km, pt */
  DEFAULT_LANG: 'en',

  /* เซิร์ฟเวอร์
     flag: de, in, sg, th, jp (ตัวอื่นจะแสดงเป็นตัวอักษร)
     ping: ค่าเริ่มต้นที่แสดง ถ้าใส่ pingUrl หน้าเว็บจะวัดจริงจาก URL นั้น */
  SERVERS: [
    { id: 'fra', name: 'RXMX - Frankfurt', country: 'de', flag: 'de', ping: 375 },
    { id: 'ind', name: 'RXMX - India', country: 'in', flag: 'in', ping: 104 },
    { id: 'sgp', name: 'RXMX - Singapore', country: 'sg', flag: 'sg', ping: 43 }
  ],
  DEFAULT_SERVER: 'fra'
};

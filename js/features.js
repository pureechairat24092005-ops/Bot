/* =========================================================
   รายการเมนูในแต่ละแท็บ — เพิ่ม/ลบ/เปลี่ยนชื่อได้ที่นี่
   type: 'row'    = แถวเต็มความกว้าง มีสวิตช์
         'grid'   = การ์ด 2 คอลัมน์ (items)
         'select' = กลุ่มปุ่มเลือก 1 ค่า (options)  even:true = ปุ่มกว้างเท่ากัน
         'range'  = แถบเลื่อนค่า min..max (step)  visual:'skeleton' = แสดงโครงกระดูกเทียบตำแหน่ง
   icon: ชื่อไอคอนใน js/icons.js   risk:true = ป้าย RISK
   desc: คำอธิบายสั้น (tooltip)
   requires / requiresValue: ซ่อน/ปิดการใช้งานอัตโนมัติเมื่อฟีเจอร์ที่อ้างอิงปิดหรือค่าไม่ตรง
   ========================================================= */
window.RXM_TABS = [
  { id: 'esp', label: 'ESP', icon: 'eye' },
  { id: 'aim', label: 'AIM', icon: 'scan-eye' },
  { id: 'combat', label: 'COMBAT', icon: 'crosshair' },
  { id: 'exploit', label: 'EXPLOIT', icon: 'zap' },
  { id: 'skin', label: 'SKIN', icon: 'shirt' }
];

window.RXM_FEATURES = {
  esp: [
    { type: 'row', id: 'rxmx_line', label: 'RXMX LINE', icon: 'zap', desc: 'เส้นเชื่อมและกรอบเป้าหมายหลักของ RXMX' },
    { type: 'grid', items: [
      { id: 'enemy_marker', label: 'Moco Enemy Marker', icon: 'map-pin', risk: true, desc: 'แสดงหมุดศัตรูผ่านผนัง' },
      { id: 'drone_radar', label: 'Drone Radar', icon: 'radar', desc: 'ตรวจจับโดรนรอบตัว' }
    ] },
    { type: 'select', id: 'marker_style', label: 'MARKER VISUAL STYLE', icon: 'palette',
      desc: 'สไตล์กรอบและหมุดเป้าหมาย', options: ['Moco', 'Clu', 'Shirou', 'Iris', 'Red', 'Ice Wall', 'Pet Break'], value: 'Moco' },
    { type: 'row', id: 'elite_mark', label: 'ELITE MARK', desc: 'ไฮไลต์เป้าหมายระดับ Elite' },
    { type: 'row', id: 'new_esp_map', label: 'NEW ESP MAP', icon: 'scan', desc: 'ESP สำหรับแผนที่ใหม่' },
    { type: 'row', id: 'esp_team_check', label: 'TEAM CHECK', icon: 'shield', desc: 'แยกสีเพื่อนร่วมทีมออกจากศัตรู' },
    { type: 'row', id: 'esp_distance', label: 'SHOW DISTANCE', icon: 'map-pin', desc: 'แสดงระยะห่างบนเป้าหมาย' },
    { type: 'row', id: 'esp_health_bar', label: 'HEALTH BAR', icon: 'activity', desc: 'แสดงแถบเลือดเป้าหมาย' },
    { type: 'row', id: 'esp_skeleton', label: 'SKELETON ESP', icon: 'scan-eye', desc: 'วาดโครงกระดูกเป้าหมาย' },
    { type: 'select', id: 'esp_box_style', label: 'BOX STYLE', icon: 'layout-grid',
      desc: 'รูปแบบกรอบ ESP', options: ['2D BOX', 'CORNER', 'CIRCLE', 'NONE'], value: '2D BOX' },
    { type: 'range', id: 'esp_max_distance', label: 'ESP MAX DISTANCE', icon: 'map-pin',
      desc: 'ระยะสูงสุดที่ ESP จะแสดงผล', min: 50, max: 500, step: 10, value: 250, unit: 'm' },
    { type: 'row', id: 'esp_vehicle', label: 'VEHICLE ESP', icon: 'car', desc: 'แสดงยานพาหนะผ่านผนัง' },
    { type: 'row', id: 'esp_loot', label: 'LOOT ESP', icon: 'package', desc: 'แสดงไอเทมและกล่องเสบียง' }
  ],

  aim: [
    { type: 'row', id: 'aim_assist', label: 'AIM ASSIST', icon: 'crosshair', desc: 'เปิด/ปิดระบบช่วยเล็ง' },
    { type: 'row', id: 'aim_collider', label: 'AIM COLLIDER', icon: 'scan', desc: 'เล็งตามกล่อง충돌แทนกระดูก' },
    { type: 'range', id: 'aim_target', label: 'AIM TARGET', icon: 'crosshair',
      desc: 'ตำแหน่งเป้าล็อกบนร่างกาย 0% = หัว 100% = อกล่าง',
      min: 0, max: 100, step: 1, value: 70, unit: '%', visual: 'skeleton' },
    { type: 'select', id: 'aim_key', label: 'AIM KEY', icon: 'key-round', even: true,
      desc: 'รูปแบบการทำงานของปุ่มเล็ง', options: ['HOLD', 'TOGGLE', 'ALWAYS'], value: 'HOLD' },
    { type: 'select', id: 'aim_button', label: 'AIM BUTTON', icon: 'scan', even: true,
      desc: 'ปุ่มที่ใช้สั่งเล็ง', options: ['LMB', 'RMB', 'SHIFT'], value: 'RMB' },
    { type: 'select', id: 'aim_priority', label: 'TARGET PRIORITY', icon: 'radar', even: true,
      desc: 'เกณฑ์เลือกเป้าหมายเมื่อมีหลายคน', options: ['DISTANCE', 'FOV', 'LOWEST HP'], value: 'FOV' },
    { type: 'select', id: 'aim_mode', label: 'AIM MODE', icon: 'sliders',
      desc: 'โหมดการช่วยเล็ง: Legit นุ่มนวล / Rage เร็วที่สุด / Triggerbot ยิงเมื่อเป้าอยู่กลางจอ',
      options: ['LEGIT', 'BALANCED', 'RAGE', 'TRIGGERBOT'], value: 'LEGIT' },
    { type: 'row', id: 'aim_triggerbot', label: 'TRIGGER BOT', icon: 'zap',
      desc: 'ยิงอัตโนมัติเมื่อเป้าหมายอยู่ในระยะเล็ง' },
    { type: 'select', id: 'aim_trigger_key', label: 'TRIGGER KEY', icon: 'key-round', even: true,
      desc: 'ปุ่มที่ใช้เปิด triggerbot', options: ['LMB', 'RMB', 'SHIFT', 'ALT'], value: 'LMB', requires: 'aim_triggerbot' },
    { type: 'range', id: 'aim_trigger_delay', label: 'TRIGGER DELAY', icon: 'clock',
      desc: 'หน่วงเวลาก่อนยิงเมื่อเป้าเข้ามาในระยะ', min: 0, max: 500, step: 10, value: 120, unit: 'ms', requires: 'aim_triggerbot' },
    { type: 'range', id: 'aim_fov', label: 'FOV', icon: 'scan-eye',
      desc: 'มุมมองสูงสุดที่ระบบจะมองหาเป้า', min: 30, max: 180, step: 1, value: 90, unit: '°' },
    { type: 'row', id: 'aim_draw_fov', label: 'DRAW FOV', icon: 'eye', desc: 'วาดวงกลม FOV บนหน้าจอ' },
    { type: 'range', id: 'aim_distance', label: 'MAX DISTANCE', icon: 'map-pin',
      desc: 'ระยะสูงสุดที่เล็งได้', min: 10, max: 300, step: 5, value: 150, unit: 'm' },
    { type: 'range', id: 'aim_smooth', label: 'SMOOTH', icon: 'wind',
      desc: 'ความนุ่มนวลในการขยับเมาส์', min: 0, max: 100, step: 1, value: 30, unit: '%' },
    { type: 'range', id: 'aim_smooth_x', label: 'SMOOTH X', icon: 'wind',
      desc: 'ความนุ่มนวลแกนนอน (X)', min: 0, max: 100, step: 1, value: 35, unit: '%' },
    { type: 'range', id: 'aim_smooth_y', label: 'SMOOTH Y', icon: 'wind',
      desc: 'ความนุ่มนวลแกนตั้ง (Y)', min: 0, max: 100, step: 1, value: 35, unit: '%' },
    { type: 'row', id: 'aim_humanize', label: 'HUMANIZE', icon: 'user-round',
      desc: 'เพิ่มการสั่นและความหน่วงแบบคนเล่นจริง' },
    { type: 'range', id: 'aim_humanize_x', label: 'HUMANIZE X', icon: 'wind',
      desc: 'การแกว่งของเมาส์แกน X', min: 0, max: 100, step: 1, value: 20, unit: '%', requires: 'aim_humanize' },
    { type: 'range', id: 'aim_humanize_y', label: 'HUMANIZE Y', icon: 'wind',
      desc: 'การแกว่งของเมาส์แกน Y', min: 0, max: 100, step: 1, value: 20, unit: '%', requires: 'aim_humanize' },
    { type: 'select', id: 'aim_smooth_type', label: 'SMOOTH CURVE', icon: 'activity',
      desc: 'เส้นโค้งการเคลื่อนกล้อง', options: ['LINEAR', 'EASE IN', 'EASE OUT', 'SPLINE'], value: 'LINEAR' },
    { type: 'range', id: 'aim_accuracy', label: 'ACCURACY', icon: 'crosshair',
      desc: 'เปอร์เซ็นต์ความแม่นยำในการล็อกเป้า', min: 0, max: 100, step: 1, value: 95, unit: '%' },
    { type: 'range', id: 'aim_miss_chance', label: 'MISS CHANCE', icon: 'x',
      desc: 'โอกาสที่จะเล็งพลาดโดยเจตนา', min: 0, max: 100, step: 1, value: 5, unit: '%' },
    { type: 'row', id: 'aim_visibility', label: 'VISIBILITY CHECK', icon: 'eye',
      desc: 'เล็งเฉพาะเป้าที่มองเห็นได้ ไม่ทะลุกำแพง' },
    { type: 'select', id: 'aim_vis_mode', label: 'VISIBILITY MODE', icon: 'scan-eye',
      desc: 'วิธีตรวจสอบการมองเห็นเป้าหมาย', options: ['RAYCAST', 'BONE', 'RENDER'], value: 'RAYCAST', requires: 'aim_visibility' },
    { type: 'select', id: 'aim_target_filter', label: 'TARGET FILTER', icon: 'filter',
      desc: 'ตัวกรองเป้าหมายเพิ่มเติม', options: ['ALL', 'VISIBLE', 'NEAREST', 'WEAKEST'], value: 'ALL' },
    { type: 'row', id: 'aim_ignore_knocked', label: 'IGNORE KNOCKED', icon: 'shield', desc: 'ไม่เล็งเป้าที่ถูกทำให้ล้มแล้ว' },
    { type: 'row', id: 'aim_ignore_bots', label: 'IGNORE BOTS', icon: 'box', desc: 'ไม่เล็งบอท' },
    { type: 'range', id: 'aim_switch_delay', label: 'SWITCH DELAY', icon: 'clock',
      desc: 'หน่วงเวลาก่อนสลับเป้าหมายใหม่', min: 0, max: 500, step: 10, value: 150, unit: 'ms' },
    { type: 'range', id: 'aim_reset_delay', label: 'RESET DELAY', icon: 'refresh-cw',
      desc: 'หน่วงเวลาก่อนรีเซ็ตกลับตำแหน่งเดิม', min: 0, max: 1000, step: 10, value: 250, unit: 'ms' },
    { type: 'row', id: 'aim_draw_line', label: 'DRAW TARGET LINE', icon: 'activity',
      desc: 'วาดเส้นจากกลางจอไปยังเป้าหมาย' },
    { type: 'select', id: 'aim_line_style', label: 'LINE STYLE', icon: 'palette',
      desc: 'สไตล์เส้นเป้าหมาย', options: ['SOLID', 'DASHED', 'GLOW'], value: 'SOLID', requires: 'aim_draw_line' },
    { type: 'range', id: 'aim_line_width', label: 'LINE WIDTH', icon: 'sliders',
      desc: 'ความหนาของเส้นเป้าหมาย', min: 1, max: 6, step: 1, value: 2, unit: 'px', requires: 'aim_draw_line' },
    { type: 'row', id: 'aim_highlight_target', label: 'HIGHLIGHT TARGET', icon: 'sparkles',
      desc: 'ไฮไลต์เป้าหมายที่กำลังล็อกอยู่' },
    { type: 'range', id: 'aim_prediction', label: 'PREDICTION', icon: 'rocket',
      desc: 'คาดการณ์การเคลื่อนที่ของเป้า', min: 0, max: 100, step: 1, value: 0, unit: '%' },
    { type: 'range', id: 'aim_recoil', label: 'RECOIL CONTROL', icon: 'refresh-cw',
      desc: 'ชดเชยแรงสะท้อนของอาวุธ', min: 0, max: 100, step: 1, value: 0, unit: '%' },
    { type: 'row', id: 'aim_adv_skeleton', label: 'ADVANCED SKELETON', icon: 'scan-eye',
      desc: 'แสดงโครงกระดูกเป้าหมายแบบละเอียดพร้อมไฮไลต์ข้อต่อ' },
    { type: 'select', id: 'aim_bone_mode', label: 'BONE MODE', icon: 'sliders',
      desc: 'ส่วนของโครงกระดูกที่ใช้เล็ง', options: ['HEAD', 'NECK', 'CHEST', 'FULL'], value: 'FULL', requires: 'aim_adv_skeleton' },
    { type: 'range', id: 'aim_bone_thickness', label: 'BONE THICKNESS', icon: 'sliders',
      desc: 'ความหนาของเส้นกระดูก', min: 1, max: 5, step: 1, value: 2, unit: 'px', requires: 'aim_adv_skeleton' }
  ],

  combat: [
    { type: 'grid', items: [
      { id: 'headshot_halal', label: 'Headshot Halal', icon: 'crosshair', desc: 'เพิ่มโอกาสยิงเข้าหัว' },
      { id: 'enemy_pull', label: 'Enemy Pull', icon: 'magnet', desc: 'ดึงศัตรูเข้ามาใกล้' },
      { id: 'auto_revive', label: 'Auto Revive', icon: 'heart', desc: 'ฟื้นคืนชีพอัตโนมัติ' },
      { id: 'auto_finish', label: 'Auto Finish', icon: 'syringe', desc: 'เก็บศัตรูที่ล้มอัตโนมัติ' },
      { id: 'homer_0_delay', label: 'Homer 0 Delay', icon: 'rocket', desc: 'ยิงกระสุนแบบไม่หน่วง' },
      { id: 'headshot_killfeed', label: 'Headshot Killfeed', icon: 'skull', desc: 'แสดง killfeed เข้าหัว' }
    ] },
    { type: 'grid', items: [
      { id: 'no_reload', label: 'No Reload', icon: 'refresh-cw', risk: true, desc: 'ไม่ต้องรีโหลดกระสุน' },
      { id: 'no_recoil', label: 'No Recoil', icon: 'wind', desc: 'ปิดแรงสะท้อนอาวุธ' },
      { id: 'fast_scope', label: 'Fast Scope', icon: 'scan-eye', desc: 'เข้าสโคปเร็วขึ้น' },
      { id: 'instant_heal', label: 'Instant Heal', icon: 'heart', desc: 'รักษาตัวทันที' },
      { id: 'auto_swap', label: 'Auto Swap', icon: 'refresh-cw', desc: 'สลับอาวุธอัตโนมัติเมื่อกระสุนหมด' },
      { id: 'bullet_track', label: 'Bullet Track', icon: 'crosshair', risk: true, desc: 'ปรับวิถีกระสุนตามเป้า' }
    ] }
  ],

  exploit: [
    { type: 'grid', items: [
      { id: 'speed_halal', label: 'Speed Halal', icon: 'wind', risk: true, desc: 'เพิ่มความเร็วเคลื่อนที่' },
      { id: 'gloo_inverted', label: 'Gloo Wall Inverted', icon: 'refresh-cw', desc: 'กลับด้านกำแพง Gloo' },
      { id: 'drop_platform', label: 'Drop Platform', icon: 'box', desc: 'สร้างแพลตฟอร์มกลางอากาศ' },
      { id: 'wall_break', label: 'Wall Break', icon: 'brick-wall', risk: true, desc: 'ทะลุกำแพงบางชนิด' },
      { id: 'climber_x', label: 'Climber X', icon: 'arrow-up', desc: 'ปีนป่ายได้เร็วขึ้น' },
      { id: 'gold_mode', label: 'Gold Mode', icon: 'shield', desc: 'โหมดโกลด์' },
      { id: 'fast_medkit', label: 'Fast Medkit', icon: 'briefcase-medical', desc: 'ใช้ Medkit เร็วขึ้น' },
      { id: 'vehicle_summon', label: 'Vehicle Summon', icon: 'car', desc: 'เรียกยานพาหนะ' },
      { id: 'minecraft_mode', label: 'Minecraft Mode', icon: 'triangle-right', desc: 'โหมดบล็อกไมน์คราฟต์' },
      { id: 'winter_mode', label: 'Winter Mode', icon: 'snowflake', desc: 'โหมดฤดูหนาว' }
    ] },
    { type: 'grid', items: [
      { id: 'air_jump', label: 'Air Jump', icon: 'arrow-up', desc: 'กระโดดกลางอากาศได้' },
      { id: 'ghost_mode', label: 'Ghost Mode', icon: 'eye-off', risk: true, desc: 'ไม่ถูกตรวจจับชั่วคราว' },
      { id: 'infinite_ammo', label: 'Infinite Ammo', icon: 'package', risk: true, desc: 'กระสุนไม่จำกัด' },
      { id: 'cooldown_reset', label: 'Cooldown Reset', icon: 'refresh-cw', desc: 'รีเซ็ตคูลดาวน์สกิล' },
      { id: 'item_spawner', label: 'Item Spawner', icon: 'box', risk: true, desc: 'เสกไอเทมพื้นฐาน' },
      { id: 'night_vision', label: 'Night Vision', icon: 'eye', desc: 'มองเห็นในที่มืด' }
    ] }
  ],

  /* แท็บ SKIN: ภาพตัวอย่างไม่มีหน้านี้ ใส่รายการตัวอย่างไว้ให้แก้เอง */
  skin: [
    { type: 'row', id: 'skin_master', label: 'SKIN UNLOCK', icon: 'sparkles', desc: 'ปลดล็อกสกินทั้งหมด' },
    { type: 'grid', items: [
      { id: 'skin_weapon', label: 'Weapon Skins', icon: 'sword', desc: 'สกินอาวุธ' },
      { id: 'skin_outfit', label: 'Outfit Bundle', icon: 'shirt', desc: 'ชุดตัวละคร' },
      { id: 'skin_emote', label: 'Emote Pack', icon: 'smile', desc: 'ชุดอีโมท' },
      { id: 'skin_gloo', label: 'Gloo Wall Skin', icon: 'box', desc: 'สกินกำแพง Gloo' },
      { id: 'skin_vehicle', label: 'Vehicle Skin', icon: 'car', desc: 'สกินยานพาหนะ' },
      { id: 'skin_pet', label: 'Pet Skin', icon: 'package', desc: 'สกินสัตว์เลี้ยง' }
    ] },
    { type: 'grid', items: [
      { id: 'skin_hit_effect', label: 'Hit Effect', icon: 'sparkles', desc: 'เอฟเฟกต์เมื่อยิงโดน' },
      { id: 'skin_parachute', label: 'Parachute Skin', icon: 'wind', desc: 'สกินร่มชูชีพ' },
      { id: 'skin_gloo_effect', label: 'Gloo Effect', icon: 'shield', desc: 'เอฟเฟกต์กำแพง Gloo' },
      { id: 'skin_lobby', label: 'Lobby Theme', icon: 'palette', desc: 'ธีมห้องล็อบบี้' }
    ] },
    { type: 'select', id: 'skin_quality', label: 'SKIN QUALITY', icon: 'sliders',
      desc: 'คุณภาพการแสดงผลสกิน', options: ['LITE', 'HD', 'ULTRA'], value: 'HD' }
  ]
};

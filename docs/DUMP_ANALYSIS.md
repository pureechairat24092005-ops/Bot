# วิเคราะห์ `dump.cs` → ฟีเจอร์ในแผง RXMXVRAD

ไฟล์ต้นทาง: `/storage/emulated/0/Download/Telegram/dump.cs`
ขนาด: 2,243,599 บรรทัด (~74.8 MB) — เป็นผลจาก Il2CppDumper ของเกม Unity (Free Fire / Garena)
- โค้ดเกมหลักอยู่ที่ `// Dll : Assembly-CSharp.dll` (บรรทัด 1 ถึงประมาณ 1,765,378)
- namespace หลักของเกม: `COW`, `COW.GamePlay`, `COW.Gameplay.UGC`, `COW.HUD`
- หลายคลาส/ฟิลด์ถูก obfuscate เป็นตัวพิมพ์ใหญ่ แต่ชื่อเมธอด/ฟิลด์สาธารณะจำนวนมากยังอ่านได้
- ค่า `// 0x..` คือ **offset ของฟิลด์ใน object** สำหรับ build นี้ ต้องเช็กกับ `libil2cpp.so` ของ APK รุ่นเดียวกันเสมอ (อัปเดตเกมแล้ว offset เปลี่ยนได้)
- `dump.cs` อย่างเดียวไม่ทำให้มอดทำงาน — ต้องมีชั้น runtime (Frida / IL2CPP hook / native mod) คอยอ่าน/แก้ค่าตาม offset เหล่านี้ ส่วน backend ในโปรเจกต์นี้ทำหน้าที่เก็บสถานะแผง/คีย์/คอนฟิกเท่านั้น

## คลาสสำคัญที่เจอใน dump

| คลาส | TypeDefIndex | บรรทัดใน dump.cs | หมายเหตุ |
|---|---:|---:|---|
| `COW.GamePlay.Player` | 32128 | 1,266,101 | คลาสผู้เล่นหลัก สืบทอดจาก `AttackableEntity` |
| `COW.GamePlay.AttackableEntity` | 32215 | 1,286,817 | เป้าหมายที่โจมตีได้: `IsDead`, `TakeDamage`, `IsVisible`, `CanBeLockedByAimAssist` |
| `COW.GamePlay.PlayerNetwork` | 32664 | 1,306,245 | ภาค network ของผู้เล่น, skin map, shadow state |
| `COW.GamePlay.PlayerAttributes` | 34846 | 1,421,426 | ค่า buff/สเตตัสฝั่งผู้เล่น: speed, infinite ice wall, aim assist, reload, revive ฯลฯ |
| `PlayerColliderChecker` | 441 | 11,348 | รายการ collider ตามชิ้นส่วนร่างกาย (Head/Neck/Chest/...) |
| `ColliderInfo` | 438 | 11,289 | `m_collider` (0x10), `m_hitBoxType` (0x18) |
| `HitPart` (enum) | 439 | 11,303 | `Head=0`, `Neck=1`, `Chest=2`, `Hips=3`, ... `WeakPoint=19` |
| `HitDetectColliderHelper` | 34569 | 1,410,757 | ตัวช่วยแยกประเภท collider (`IsIceWall`, `IsPlayerHead`, `IsDestructiblePart`, ...) |
| `BoneNameRef` / `BoneNameRefManager` | 34264 / 34265 | 1,389,857 / 1,389,893 | อ้างอิงชื่อกระดูก (bone) ของตัวละคร |
| `AvatarTrace` | 35168 | 1,439,296 | outline/visibility ของ avatar; `SetPlayerVisible(bool)` |
| `ColliderWatcher` | 35169 | 1,439,400 | trỏ tới `Collider col` (0x20) |
| `IceWall` / `LevelIceWall` | 33305 / 33552 | 1,340,556 / 1,353,281 | กำแพงน้ำแข็ง (Gloo Wall): HP, trigger, โมเดล/สกิน |
| `LevelVehicle` / `Vehicle` | 33915 / 35854 | 1,374,562 / 1,471,322 | ยานพาหนะและตัวแทน level |
| `LevelObjectVehicleCall` | 33709 | 1,362,995 | จุดเรียกยานพาหนะ |
| `LevelInGameRadar` | 33557 | 1,354,125 | เรดาร์ในเกม: `RadarID`, `ScanRadius`, `PlayerPositions`, `InScan`, `GetLeftCD()` |
| `ClimbingTrigger` / `LevelClimbingTrigger` | 33255 / 33401 | 1,337,866 / 1,345,981 | จุดปีน/ไต่ผนัง |
| `LevelMovePlatform` | 33627 | 1,358,067 | แพลตฟอร์มเคลื่อนที่/แพลตฟอร์มวาง |
| `GameVarDef` | 12013 | 327,966 | ค่าคงที่เกมจำนวนมาก (speed, damage ratio, Homer, ฯลฯ) |
| `WeaponAimAssistAutoAbsorbData` | 11875 | 317,449 | พารามิเตอร์ aim assist/auto absorb |
| `EAimAssist` (enum) | 13600 | 425,217 | `AllOn=0`, `OffOnSighting=1`, `AllOff=2` |
| `NotifyShowDataKill` | 16031 | 548,632 | ข้อมูล kill feed: `KillType` (0x10), `IsHeadShot` (0x48), `SetKillData(...)` |
| `FinalShotCamera` / `FinalShotCameraAnimationManager` | 32320 / 32321 | 1,290,185 / 1,290,211 | กล้อง/แอนิเมชันจังหวะปิดฉาก (finish/execution) |
| `WeaponSkinData` | 11200 | 293,029 | ข้อมูลสกินอาวุธ (`WeaponID` 0xB4, `inGameRes1P` 0x90, `inGameRes3P` 0x9C) |
| `VehicleSkinData` | 11206 | 293,471 | ข้อมูลสกินยานพาหนะ |
| `IceWallSkinData` | 11397 | 301,155 | `skinid` (0x10), `inGameRes` (0x14) |
| `PetSkinInfo` | 6708 | 188,914 | ข้อมูลสกินสัตว์เลี้ยง |
| `ClothesPrivilegeData` | 11183 | 292,264 | ข้อมูลเสื้อผ้า/สิทธิพิเศษ |
| `RandomSkinInfo` | 7234 | 198,707 | ข้อมูลสุ่มสกิน |

## แมปฟีเจอร์ในแผง → ข้อมูลใน dump

### แท็บ ESP

| id / ป้ายในแผง | กลไกที่เกี่ยวข้อง | อ้างอิงใน dump |
|---|---|---|
| `enemy_marker` — Moco Enemy Marker | วาดมาร์กเกอร์ศัตรูจากตำแหน่ง/กระดูกหัว-คอ เลือกศัตรูด้วยทีม | `Player` (1,266,101): `TeamMapMark` 0x534, `ShowMapMark` 0x540, `ShowMarkBtn` 0x541, `MainCameraTransform` 0x3F0, `Speed` 0x568, `IsClientBot` 0x4A8; `Player.get_HeadCollider()` (1,269,952), `get_HeadBoneTransform<T>()` (1,270,418), `RootTF()`, `get_TeamIndex()`; `AttackableEntity.IsSameTeamWithPlayerID()` / `IsVisible<T>()` / `CanBeLockedByAimAssist`; `BoneNameRef`; `AvatarTrace.SetPlayerVisible(bool)` |
| `drone_radar` — Drone Radar | เรดาร์/สแกนตำแหน่งผู้เล่น | `LevelInGameRadar` (1,354,125): `CenterPos` 0x168, `ScanRadius` 0x164, `PlayerPositions` 0x178, `InScan` 0x184, `OnRadarRefreshInfo(...)`, `OnRadarUpdatePlayerPos(Vector3)`, `GetLeftCD()`, `IsInCD()`; `RadarSpawnConfig` (1,378,809); ไม่มีคลาสชื่อ Drone โดยตรง |
| `marker_style` — Moco / Clu / Shirou / Iris / Red / Ice Wall / Pet Break | สไตล์การแสดงผลмарก์เกอร์ (เป็น preset ฝั่งแผง/mod) | ไม่มีคลาส `Clu`, `Shirou`, `Iris` ใน dump; `Moco` พบเฉพาะอีเวนต์ `MocoMonth*` (เช่น `MocoMonthEnemyDesc` 270,798); `Ice Wall` → `IceWall`/`LevelIceWall`; `Pet Break` → `PetInfo`, `PetSkinInfo`, `PetActionInfo`, `NetworkPet`; `Red` เป็นเพียงสีที่ mod กำหนด |
| `elite_mark` — ELITE MARK | มาร์ก/ไฮไลต์เป้าหมายพิเศษ | ใช้ฐานเดียวกับ `enemy_marker`: `Player`/`PlayerNetwork` + `PlayerColliderChecker`; ไม่มี символа `EliteMark` ใน dump (เป็นชื่อ preset ของแผง) |
| `new_esp_map` — NEW ESP MAP | แสดงตำแหน่งศัตรูบนแผนที่/มินิแมป | `PlayerAttributes.ShowEnermyTargetOnMap` 0x1C0, `ShowEnermyTargetOnHud` 0x1C1, `ShowEnemyFootStep` 0x1C2 (1,421,510–1,421,512); `Player.TeamMapMark` 0x534; `LevelInGameRadar` |
| `rxmx_line` — RXMX LINE | เส้นชี้/ลากไปยังเป้าหมาย (วาดด้วย camera) | ใช้ `Player.MainCameraTransform` (0x3F0) + `Camera.WorldToScreenPoint` ของ UnityEngine ร่วมกับตำแหน่งจาก `Player`/`BoneNameRef` |

### แท็บ COMBAT

| id / ป้ายในแผง | กลไกที่เกี่ยวข้อง | อ้างอิงใน dump |
|---|---|---|
| `aim_collider` — AIM COLLIDER | เลือก collider ของศัตรูเป็นเป้าช่วยเล็ง | `PlayerColliderChecker` (11,348): `m_colliderInfoList` 0x20, `FindColliders()`, `ActiveColliders()`, `GetPartByCollider(Collider)`, `GetPartsMask(List<int>)`; `ColliderInfo.m_collider` 0x10 + `m_hitBoxType` 0x18; `HitPart` (11,303); `HitDetectColliderHelper.IsPlayerHead()`; `Player.get_HeadCollider()` (1,269,952); `Player.m_AimAssist` 0x640, `m_AimAssistForIceWall` 0x648; `PlayerAttributes.BuffEcaWeaponAimAssist` 0x378; `WeaponAimAssistAutoAbsorbData`; `EAimAssist` |
| `collider_bone` — HEAD / HEAD/NECK / NECK | เลือกชิ้นส่วนเป้าเล็ง | `HitPart` enum: `Head=0`, `Neck=1`, `Chest=2` (11,303); `Player.get_HeadBoneTransform<T>()` (1,270,418), `get_SpineBoneTransform()`, `get_ShoulderBoneTransform()`, `get_BipBoneTransform()`, `get_HipsBoneTransform()`; `BoneNameRef` |
| `headshot_halal` — Headshot Halal | บังคับ/ช่วยเล็ง=head | `Player.SetAimRotation(Quaternion, bool)` (1,270,108); `get_HeadCollider()`; `Player.IsInNoHeadShotState()` (1,273,403); `PlayerAttributes.BuffEcaWeaponAimAssist` 0x378; `GameVarDef.HitDamageRatioHead` 0x390 / `Body` 0x394 / `Limb` 0x398 (328,261+) |
| `enemy_pull` — Enemy Pull | ดึงศัตรูเข้ามา (ทักษะ/แก้ตำแหน่ง) | ไม่มีคลาส/ฟิลด์ชื่อ `EnemyPull` โดยตรง; ใกล้เคียงสุดคือกลไกทักษะดึงเป้า (`Naru2NBGPPainUniversalPull` ใน enum ของ `Player`) และการแก้ transform ของ `PlayerNetwork` (ต้องผ่าน network sync จึงจะเห็นผลจริง) |
| `auto_revive` — Auto Revive | ฟื้นตัวเอง/ตอบรับ revive อัตโนมัติ | `Player.get_IsReallyDead()` (1,270,221), `get_IsPendingRevive()` (1,270,225), `StartPendingRevive(...)` (1,273,191), `ReviveInitState(...)`, `GetSelfReviveCount()` (1,278,547), `get_CurLeftFreeAutoReviveNum()` (1,278,228), `get_CurMaxFreeAutoReviveNum()` (1,278,231), `get_CanBuyRevive()`, `get_IsInGulagPendingRevive()`; `PlayerAttributes.ReviveCardDiscount` 0x3E8; `ReviveCheckPointTrigger` (2,305), `LevelRevivezone` (1,367,170), `NBReviveEffect` (1,391,955), `ReviveTokenUsed` |
| `auto_finish` — Auto Finish | จัดการ/ยิงซ้ำจังหวะศัตรูหมดสภาพ (finish) | `FinalShotCamera` (1,290,185), `FinalShotCameraAnimationManager` (1,290,211), `PlayerAttributes.ExecuteDamageScale` 0x168, `ExecuteDamageExclueType` 0x170, `Player.LastLockFireFinishTime` 0x1150 (1,266,993), `GetLockFireFinishProgress()`, `WithinRunLockFireFinishContinueShootInterval()`; `WeaponExectuionTrigger` (351,353) |
| `homer_0_delay` — Homer 0 Delay | ลดดีเลย์/คูลดาวน์ทักษะ Homer | `GameVarDef.HomerSkillID` (บรรทัด 332,451, offset 0x3794), `GameVarDef.DelayShowHomerSkillHint` 0x38A4 (332,534); `PlayerAttributes.ActiveSkillCdReduction` 0x1E8 (1,421,520), `PetSkillCDReduction` 0x1E4 (1,421,519); สกิล Homer เป็นข้อมูล CSV/ทักษะของผู้เล่น ไม่มีคลาส `Homer` แยก |
| `headshot_killfeed` — Headshot Killfeed | แสดง kill feed ว่าเป็นการยิงหัว | `NotifyShowDataKill` (548,632): `KillType` 0x10, `KillerID` 0x18, `BeKilledID` 0x30, `IsHeadShot` 0x48, `SetKillData(bool isHeadShot, victim, killer, ...)`; `NotificationKillType` (548,578); `EPrivilegeKillIconType` (548,606) มี `HeadShootFirstKillIcon`, `DoubleHeadShootKillIcon`, ...; `Player.PlayerKillEvt` 0xD8 (1,266,210) |

### แท็บ EXPLOIT

| id / ป้ายในแผง | กลไกที่เกี่ยวข้อง | อ้างอิงใน dump |
|---|---|---|
| `speed_halal` — Speed Halal | เพิ่มความเร็วเคลื่อนที่ | `Player.Speed` 0x568 (1,266,375); `PlayerAttributes.RunSpeedUpScale` 0x2C0 (1,421,570), `ForceSetRunAndDashSpeed` 0x3C8 (1,421,617), `FallingSpeedUpScale` 0x2BC; `Player.ProcessPlayerGiveDeltaSpeedScaleAction(...)` (1,268,706); `Player.CharacterController` (property `OIGCCALBJDP`, ฟิลด์ `DFLDHLFENGD` 0x4E0), `Player.SetIgnoreMoveInput(bool)` (1,269,359); `GameVarDef.RunSpeed` 0xEC (328,055), `DashSpeedScale` 0xF0 (328,056), `CrouchSpeed` 0xF4 |
| `gloo_inverted` — Gloo Wall Inverted | กำแพงน้ำแข็ง/Gloo Wall (ทิศทาง/รูปร่าง) | `IceWall` (1,340,556): `LevelIceWall` prop, `IceWallHP`, `TakeDamage(...)`; `LevelIceWall` (1,353,281): `m_IceWall` 0x138, `m_IceWallTrigger` 0x140, `Init(...)`, `UpdateShadowState(...)`; `PlayerAttributes.InfiniteIceWall` 0xC4 (1,421,457), `PreInfiniteIceWall` 0xC5; `Player.ProcessInfiniteIceWallAction(...)` (1,268,877), `UpdateIceWallMakerProcess`, `get_NewIceWallCount()`, `CreateAddIceWallEffect(Vector3)`; ไม่มีฟิลด์ชื่อ `Inverted` โดยตรง (การกลับด้านเป็นรูปทรง/transform ฝั่ง mod) |
| `drop_platform` — Drop Platform | แพลตฟอร์มเคลื่อนที่/วางแพลตฟอร์ม | `LevelMovePlatform` (1,358,067); `Player.ForceEnterMovePlatform(LevelMovePlatform)` / `ForceExitMovePlatform()` / `OnStartPlatformJumping(...)` / `IsInMovePlatform()` / `TryAddPlatformToPendingList(...)` / `OnExitMovePlatform(...)`; `LevelConveyerPlatform`, `LevelMotionPlatform`, `LevelEscortBossMovePlatform` |
| `wall_break` — Wall Break | ทำลาย/ทะลุกำแพงน้ำแข็ง | `IceWall.TakeDamage(...)` / `TakeDamageByVehicle(...)` (1,340,556+); `LevelIceWall.UpdateShadowState`; `HitDetectColliderHelper.IsIceWall()` / `IsDestructiblePart()` / `IsIceDestructible()` (1,410,757+); `LevelVirtualIceWall` (1,375,134); `LevelDeIceWallZone` (1,348,265) |
| `climber_x` — Climber X | ปีน/ไต่กำแพง/จุดปีน | `ClimbingTrigger` (1,337,866): `TriggerType` 0x34, `AngleRange` 0x38, `CrossLength` 0x3C, `CrossHeight` 0x40, `TriggerTag` 0x48, `TriggerEnable` 0x68, `GetCrossHeight()`, `CalcFixCrossHeight()`; `LevelClimbingTrigger` (1,345,981); `Player.get_IsReadyToClimb()` (1,275,495), `RequestStartClimb(bool)` (1,275,549), `RequestEndClimb(bool)`, `get_CurrentClimbTrigger()`, `get_ClimbStatus()` |
| `gold_mode` — Gold Mode | ไม่พบคลาส/ฟิลด์ชื่อ Gold Mode ใน dump | ใกล้เคียงกับค่าปรับแต่งฝั่งผู้เล่นใน `PlayerAttributes`: `DamageAdditionScale` 0x15C (1,421,489), `ExecuteDamageScale` 0x168 (1,421,491), `ReloadNoConsumeAmmoclip` 0x110 (1,421,478), `ShootNoReload` 0x111 (1,421,479), `ActiveSkillCdReduction` 0x1E8; ชื่อ Gold Mode น่าจะเป็นป้ายการทำงานฝั่ง mod |
| `fast_medkit` — Fast Medkit | ใช้/เล่นแอนิเมชัน medic kit เร็วขึ้น | `Player.get_IsPlayingMedKit()` (1,272,891), `get_IsUsingMedKit()` (1,277,592), `get_CanMedkitOnMove()` (1,277,586), `SetMedkitAudio(GameObject)` / `StopMedkitAudio()`; `PlayerAttributes.Eighth_GP_InfiniteHealer` 0x2AC (1,421,563); `QuickUseMedkitSortConfigData` (310,385), `UIHudQuickUseMedkitController`; เวลาใช้งานจริงเป็นค่าข้อมูล CSV |
| `vehicle_summon` — Vehicle Summon | เรียก/สร้างยานพาหนะ | `LevelObjectVehicleCall` (1,362,995), `LevelVehicle` (1,374,562): `m_Vehicle` 0x1F8, `IsLocalPlayerEnteredTrigger` 0x200, `IsInOverdrive` 0x23D, `SetVehicleData(...)`, `GetTeamID()`, `DoAction/SyncAction`; `Vehicle` (1,471,322); `VehicleResetPos` (7,436); `Player.CachedLastDriveVehicleObjID` 0x544 (1,266,369), `Player.m_GetInVehicle` 0x500 (1,266,339) |
| `minecraft_mode` — Minecraft Mode | ไม่มีคลาส `Minecraft` ใน dump; น่าจะหมายถึงโหมดสร้าง/วางบล็อก (UGC/BlockEdit) | namespace `COW.Gameplay.UGC.BlockEdit` (มีอยู่จริงใน dump), `UGC*RepItem` หลายคลาส; `LevelVirtualIceWall`; ต้องตรวจ `UGC` block edit เพิ่มถ้าจะทำจริง |
| `winter_mode` — Winter Mode | สภาพแวดล้อม/โหมดฤดูหนาว | `LevelObjectWinterLandIsland` (1,363,268), `LevelObjectWinterLandDeer` (1,363,084), `WinterLandIslandCylinderRegionDetector` (1,475,004), `LevelDeIceWallZone` (1,348,265), `WeatherRelatedGameObject`; ฟิลด์ `Player.WinterlandIgnoreHighFalling`, `IsInWinterlandIslandCylinder` 0x20A9 |

### แท็บ SKIN

| id / ป้ายในแผง | ข้อมูลที่เกี่ยวข้อง | อ้างอิงใน dump |
|---|---|---|
| `skin_master` / `skin_weapon` | ปลดล็อก/แสดงสกินอาวุธ | `WeaponSkinData` (293,029): `WeaponID` 0xB4, `inGameRes1P` 0x90, `inGameRes3P` 0x9C, `IngameKillEffect` 0x94, `FireEffect` 0x60; `WeaponSkinCustom` (88,671); `PlayerNetwork.GetWeaponOriginalSkinID(...)`, `GetPlayerWeaponSkinMap<T>()`; `PreviewChangeWeaponSkinStatComponent` (13,351) |
| `skin_outfit` | เสื้อผ้า/ชุด | `ClothesPrivilegeData` (292,264), `RandomSkinInfo` (198,707), `UMAData`/`AvatarManager` (1,285,400) และ `Player`/`AvatarTransformData` |
| `skin_emote` | อีโมต | `EmoteAvatarTouchHandler` (13,303), `PlayAvatarVoiceWithChannel`, ข้อมูลอีโมตใน `CSV`/`LevelEmote` (1,349,677) |
| `skin_gloo` | สกินกำแพงน้ำแข็ง | `IceWallSkinData` (301,155): `skinid` 0x10, `inGameRes` 0x14, `previewgameRes` 0x18; `PrimePrivilegeIceWallUI`; `IceWallSkinData` เป็นข้อมูล CSV |
| `skin_vehicle` | สกินยานพาหนะ | `VehicleSkinData` (293,471), `MotorcyleSkinInfo` (20,568), `TrikeMotorcycleSkinInfo` (20,609), `VehicleSkinInfo` (20,913) |
| `skin_pet` | สกินสัตว์เลี้ยง | `PetSkinInfo` (188,914), `PetInfo`, `PetActionInfo`, `NetworkPet` (1,409,163) |

## สรุปข้อควรระวัง

1. **ค่า offset เป็นของ build ที่ dump นี้เท่านั้น** ถ้าเกมอัปเดต ต้อง dump ใหม่หรือเทียบกับ `libil2cpp.so` รุ่นนั้น
2. ฟีเจอร์หลายตัวในแผงเป็น **ชื่อการตลาด/ป้ายฝั่ง mod** ไม่มีคลาสชื่อตรงกันใน dump (เช่น `Enemy Pull`, `Gold Mode`, `Minecraft Mode`, `Elite Mark`, สไตล์ `Clu/Shirou/Iris`) — ต้องแมปกับกลไกจริงด้านบนหรือทำเป็นฟีเจอร์ฝั่ง client ล้วน
3. เกม online มี server เป็นเจ้าของสถานะสำคัญ (ตำแหน่ง, ดาเมจ, revive, ยานพาหนะ, สกิน) การแก้ฝั่ง client อย่างเดียวอาจไม่ถูกยอมรับหรือถูก anti-cheat ตรวจพบ ควรทดสอบในห้องส่วนตัว/โหมดฝึก และเข้าใจความเสี่ยงเรื่องแบนบัญชี
4. `dump.cs` ไม่มีข้อมูล hook — ต้องใช้ร่วมกับ `libil2cpp.so`/`global-metadata.dat` และเครื่องมือเช่น Frida/IL2CPP hook เพื่อเรียกเมธอดหรือแก้ฟิลด์ตาม offset ในตารางนี้
5. backend ของ RXMXVRAD (`server.js`) เก็บคีย์, สถานะฟีเจอร์, เซิร์ฟเวอร์ และออก `/api/config` ให้แผงเท่านั้น ยังไม่มีโค้ดฝั่งเกม — ถ้าจะให้ค่าที่เปิดในแผงไปสั่งมอดจริง ต้องเพิ่มชั้น sync ระหว่าง backend กับตัวมอดในเครื่อง

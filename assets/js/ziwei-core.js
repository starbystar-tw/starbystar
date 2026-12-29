(function (global) {
  "use strict";

  const STEMS = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"];
  const BRANCHES = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"];
  const PALACE_NAMES = [
    "命宮", "兄弟宮", "夫妻宮", "子女宮", "財帛宮", "疾厄宮",
    "遷移宮", "交友宮", "官祿宮", "田宅宮", "福德宮", "父母宮"
  ];

  const PALACE_SUBTITLE_MAP = {
    "命宮": "自我本質",
    "兄弟宮": "平輩互動",
    "夫妻宮": "感情伴侶",
    "子女宮": "創造傳承",
    "財帛宮": "財務運作",
    "疾厄宮": "身心狀態",
    "遷移宮": "外在發展",
    "交友宮": "社交人脈",
    "官祿宮": "職涯成就",
    "田宅宮": "根基資產",
    "福德宮": "心靈精神",
    "父母宮": "長輩上司"
  };

  const BRIGHTNESS_SYMBOL_MAP = {
    "廟": "●",
    "旺": "◐",
    "平": "○",
    "陷": "△",
    "得": "◐",
    "利": "○",
    "不": "△"
  };

  const BRIGHTNESS_MAP = {
    "紫微": ["平", "廟", "廟", "旺", "得", "旺", "廟", "廟", "得", "旺", "得", "平"],
    "天機": ["廟", "陷", "得", "旺", "利", "平", "廟", "陷", "得", "旺", "利", "平"],
    "太陽": ["陷", "不", "旺", "廟", "廟", "旺", "廟", "得", "得", "平", "不", "陷"],
    "武曲": ["旺", "廟", "得", "利", "廟", "平", "旺", "廟", "得", "旺", "廟", "平"],
    "天同": ["旺", "不", "利", "平", "平", "廟", "陷", "不", "旺", "平", "平", "廟"],
    "廉貞": ["平", "利", "廟", "平", "利", "陷", "平", "廟", "廟", "平", "利", "陷"],
    "天府": ["廟", "廟", "廟", "得", "廟", "得", "旺", "廟", "得", "旺", "廟", "得"],
    "太陰": ["廟", "廟", "陷", "陷", "陷", "陷", "不", "不", "平", "旺", "旺", "廟"],
    "貪狼": ["旺", "廟", "平", "平", "廟", "陷", "旺", "廟", "平", "平", "廟", "陷"],
    "巨門": ["旺", "不", "廟", "廟", "陷", "平", "旺", "不", "廟", "廟", "陷", "旺"],
    "天相": ["廟", "廟", "廟", "陷", "得", "得", "旺", "得", "廟", "陷", "得", "得"],
    "天梁": ["廟", "旺", "廟", "廟", "廟", "陷", "廟", "旺", "陷", "得", "廟", "陷"],
    "七殺": ["旺", "廟", "廟", "平", "廟", "平", "旺", "廟", "廟", "平", "廟", "平"],
    "破軍": ["廟", "旺", "得", "陷", "旺", "平", "廟", "旺", "得", "陷", "旺", "平"]
  };

  const NAYIN_BUREAU = {
    "甲子": 4, "乙丑": 4, "丙寅": 6, "丁卯": 6, "戊辰": 3, "己巳": 3, "庚午": 5, "辛未": 5, "壬申": 4, "癸酉": 4,
    "甲戌": 6, "乙亥": 6, "丙子": 2, "丁丑": 2, "戊寅": 5, "己卯": 5, "庚辰": 4, "辛巳": 4, "壬午": 3, "癸未": 3,
    "甲申": 2, "乙酉": 2, "丙戌": 5, "丁亥": 5, "戊子": 6, "己丑": 6, "庚寅": 3, "辛卯": 3, "壬辰": 2, "癸巳": 2,
    "甲午": 4, "乙未": 4, "丙申": 6, "丁酉": 6, "戊戌": 3, "己亥": 3, "庚子": 5, "辛丑": 5, "壬寅": 4, "癸卯": 4,
    "甲辰": 6, "乙巳": 6, "丙午": 2, "丁未": 2, "戊申": 5, "己酉": 5, "庚戌": 4, "辛亥": 4, "壬子": 3, "癸丑": 3,
    "甲寅": 2, "乙卯": 2, "丙辰": 5, "丁巳": 5, "戊午": 6, "己未": 6, "庚申": 3, "辛酉": 3, "壬戌": 2, "癸亥": 2
  };

  const BUREAU_NAMES = {
    2: "水二局",
    3: "木三局",
    4: "金四局",
    5: "土五局",
    6: "火六局"
  };

  const GRID_POSITIONS = {
    5: { col: 1, row: 1 }, 6: { col: 2, row: 1 }, 7: { col: 3, row: 1 }, 8: { col: 4, row: 1 },
    9: { col: 4, row: 2 }, 10: { col: 4, row: 3 }, 11: { col: 4, row: 4 }, 0: { col: 3, row: 4 },
    1: { col: 2, row: 4 }, 2: { col: 1, row: 4 }, 3: { col: 1, row: 3 }, 4: { col: 1, row: 2 }
  };

  // Deterministic 1900-2099 compressed Chinese lunar calendar table (HKO-verified 1901-2099).
  // Each 20-bit entry encodes: leap month days (bit 16), 12 normal month lengths (bits 15..4),
  // and leap month number (bits 3..0). Base date: Lunar 1900-01-01 = Gregorian 1900-01-31.
  const LUNAR_INFO = [
    0x04bd8, 0x04ae0, 0x0a570, 0x054d5, 0x0d260, 0x0d950, 0x16554, 0x056a0, 0x09ad0, 0x055d2, // 1900-1909
    0x04ae0, 0x0a5b6, 0x0a4d0, 0x0d250, 0x1d255, 0x0b540, 0x0d6a0, 0x0ada2, 0x095b0, 0x14977, // 1910-1919
    0x04970, 0x0a4b0, 0x0b4b5, 0x06a50, 0x06d40, 0x1ab54, 0x02b60, 0x09570, 0x052f2, 0x04970, // 1920-1929
    0x06566, 0x0d4a0, 0x0ea50, 0x16a95, 0x05ad0, 0x02b60, 0x186e3, 0x092e0, 0x1c8d7, 0x0c950, // 1930-1939
    0x0d4a0, 0x1d8a6, 0x0b550, 0x056a0, 0x1a5b4, 0x025d0, 0x092d0, 0x0d2b2, 0x0a950, 0x0b557, // 1940-1949
    0x06ca0, 0x0b550, 0x15355, 0x04da0, 0x0a5b0, 0x14573, 0x052b0, 0x0a9a8, 0x0e950, 0x06aa0, // 1950-1959
    0x0aea6, 0x0ab50, 0x04b60, 0x0aae4, 0x0a570, 0x05260, 0x0f263, 0x0d950, 0x05b57, 0x056a0, // 1960-1969
    0x096d0, 0x04dd5, 0x04ad0, 0x0a4d0, 0x0d4d4, 0x0d250, 0x0d558, 0x0b540, 0x0b6a0, 0x195a6, // 1970-1979
    0x095b0, 0x049b0, 0x0a974, 0x0a4b0, 0x0b27a, 0x06a50, 0x06d40, 0x0af46, 0x0ab60, 0x09570, // 1980-1989
    0x04af5, 0x04970, 0x064b0, 0x074a3, 0x0ea50, 0x06b58, 0x05ac0, 0x0ab60, 0x096d5, 0x092e0, // 1990-1999
    0x0c960, 0x0d954, 0x0d4a0, 0x0da50, 0x07552, 0x056a0, 0x0abb7, 0x025d0, 0x092d0, 0x0cab5, // 2000-2009
    0x0a950, 0x0b4a0, 0x0baa4, 0x0ad50, 0x055d9, 0x04ba0, 0x0a5b0, 0x15176, 0x052b0, 0x0a930, // 2010-2019
    0x07954, 0x06aa0, 0x0ad50, 0x05b52, 0x04b60, 0x0a6e6, 0x0a4e0, 0x0d260, 0x0ea65, 0x0d530, // 2020-2029
    0x05aa0, 0x076a3, 0x096d0, 0x04afb, 0x04ad0, 0x0a4d0, 0x1d0b6, 0x0d250, 0x0d520, 0x0dd45, // 2030-2039
    0x0b5a0, 0x056d0, 0x055b2, 0x049b0, 0x0a577, 0x0a4b0, 0x0aa50, 0x1b255, 0x06d20, 0x0ada0, // 2040-2049
    0x14b63, 0x09370, 0x049f8, 0x04970, 0x064b0, 0x168a6, 0x0ea50, 0x06aa0, 0x1a6c4, 0x0aae0, // 2050-2059
    0x092e0, 0x0d2e3, 0x0c960, 0x0d557, 0x0d4a0, 0x0da50, 0x05d55, 0x056a0, 0x0a6d0, 0x055d4, // 2060-2069
    0x052d0, 0x0a9b8, 0x0a950, 0x0b4a0, 0x0b6a6, 0x0ad50, 0x055a0, 0x0aba4, 0x0a5b0, 0x052b0, // 2070-2079
    0x0b273, 0x06930, 0x07337, 0x06aa0, 0x0ad50, 0x14b55, 0x04b60, 0x0a570, 0x054e4, 0x0d160, // 2080-2089
    0x0e968, 0x0d520, 0x0daa0, 0x16aa6, 0x056d0, 0x04ae0, 0x0a9d4, 0x0a2d0, 0x0d150, 0x0f252  // 2090-2099
  ];

  const MAX_LUNAR_YEAR = 1900 + LUNAR_INFO.length - 1;
  const MS_PER_DAY = 86400000;
  const BASE_UTC_MS = Date.UTC(1900, 0, 31);

  function leapMonth(year) {
    return LUNAR_INFO[year - 1900] & 0xf;
  }

  function leapDays(year) {
    if (!leapMonth(year)) return 0;
    return (LUNAR_INFO[year - 1900] & 0x10000) ? 30 : 29;
  }

  function monthDays(year, month) {
    return (LUNAR_INFO[year - 1900] & (0x10000 >> month)) ? 30 : 29;
  }

  function lunarYearDays(year) {
    let sum = 348;
    const info = LUNAR_INFO[year - 1900];
    for (let i = 0x8000; i > 0x8; i >>= 1) {
      sum += (info & i) ? 1 : 0;
    }
    return sum + leapDays(year);
  }

  /**
   * Silent deterministic Gregorian-to-Lunar conversion (1900-01-31 ~ 2099-12-31).
   * Leap months follow the mainstream ZiWei convention silently:
   * day 1-15 stays on the current month; day 16+ advances to the next month.
   */
  function solarToLunar(year, month, day) {
    const targetUtcMs = Date.UTC(year, month - 1, day);
    let offset = Math.round((targetUtcMs - BASE_UTC_MS) / MS_PER_DAY);

    if (offset < 0 || year > MAX_LUNAR_YEAR + 1) {
      throw new RangeError("Date out of supported range (1900-01-31 to 2099-12-31).");
    }

    let lYear = 1900;
    let temp = 0;
    while (lYear <= MAX_LUNAR_YEAR && offset > 0) {
      temp = lunarYearDays(lYear);
      if (offset < temp) break;
      offset -= temp;
      lYear += 1;
    }

    if (lYear > MAX_LUNAR_YEAR) {
      throw new RangeError("Date out of supported range (1900-01-31 to 2099-12-31).");
    }

    const leap = leapMonth(lYear);
    let isLeap = false;
    let leapDone = false;
    let lMonth = 1;

    for (let i = 1; i <= 12; i++) {
      if (leap > 0 && !leapDone && i === (leap + 1)) {
        i -= 1;
        isLeap = true;
        leapDone = true;
        temp = leapDays(lYear);
      } else {
        temp = monthDays(lYear, i);
      }

      if (offset < temp) {
        lMonth = i;
        break;
      }

      offset -= temp;
      if (isLeap) {
        isLeap = false;
      }
      lMonth = i + 1;
    }

    const lDay = offset + 1;
    let effectiveYear = lYear;
    let effectiveMonth = lMonth;

    if (isLeap && lDay >= 16) {
      if (lMonth === 12) {
        effectiveMonth = 1;
        effectiveYear = lYear + 1;
      } else {
        effectiveMonth = lMonth + 1;
      }
    }

    return {
      year: effectiveYear,
      month: effectiveMonth,
      rawYear: lYear,
      rawMonth: lMonth,
      day: lDay,
      isLeap: isLeap
    };
  }

  function addSolarDays(year, month, day, delta) {
    const dt = new Date(Date.UTC(year, month - 1, day + delta));
    return {
      year: dt.getUTCFullYear(),
      month: dt.getUTCMonth() + 1,
      day: dt.getUTCDate()
    };
  }

  function parseSolarDate(solarDateStr) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(solarDateStr || "").trim());
    if (!match) return null;
    const year = parseInt(match[1], 10);
    const month = parseInt(match[2], 10);
    const day = parseInt(match[3], 10);
    const check = new Date(Date.UTC(year, month - 1, day));
    if (
      year < 1900 || year > MAX_LUNAR_YEAR ||
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== (month - 1) ||
      check.getUTCDate() !== day
    ) {
      return null;
    }
    return { year, month, day };
  }

  const ZIWEI_GROUP = [
    { name: "紫微", offset: 0 }, { name: "天機", offset: -1 },
    { name: "太陽", offset: -3 }, { name: "武曲", offset: -4 },
    { name: "天同", offset: -5 }, { name: "廉貞", offset: -8 }
  ];
  const TIANFU_GROUP = [
    { name: "天府", offset: 0 }, { name: "太陰", offset: 1 },
    { name: "貪狼", offset: 2 }, { name: "巨門", offset: 3 },
    { name: "天相", offset: 4 }, { name: "天梁", offset: 5 },
    { name: "七殺", offset: 6 }, { name: "破軍", offset: 10 }
  ];
  const KUI_MAP = [1, 0, 11, 11, 1, 0, 1, 6, 3, 3];
  const YUE_MAP = [7, 8, 9, 9, 7, 8, 7, 2, 5, 5];
  const LU_CUN_MAP = [2, 3, 5, 6, 5, 6, 8, 9, 11, 0];
  const SIHUA_TABLES_TONG_JI = [
    { "廉貞": "祿", "破軍": "權", "武曲": "科", "太陽": "忌" },
    { "天機": "祿", "天梁": "權", "紫微": "科", "太陰": "忌" },
    { "天同": "祿", "天機": "權", "文昌": "科", "廉貞": "忌" },
    { "太陰": "祿", "天同": "權", "天機": "科", "巨門": "忌" },
    { "貪狼": "祿", "太陰": "權", "右弼": "科", "天機": "忌" },
    { "武曲": "祿", "貪狼": "權", "天梁": "科", "文曲": "忌" },
    { "太陽": "祿", "武曲": "權", "天府": "科", "天同": "忌" },
    { "巨門": "祿", "太陽": "權", "文曲": "科", "文昌": "忌" },
    { "天梁": "祿", "紫微": "權", "左輔": "科", "武曲": "忌" },
    { "破軍": "祿", "巨門": "權", "太陰": "科", "貪狼": "忌" }
  ];
  const SIHUA_TABLES_ALT = SIHUA_TABLES_TONG_JI.map((t, i) => (
    i === 6 ? { "太陽": "祿", "武曲": "權", "太陰": "科", "天同": "忌" } : t
  ));
  const LIFE_LORDS = ["貪狼", "巨門", "祿存", "文曲", "廉貞", "武曲", "破軍", "武曲", "廉貞", "文曲", "祿存", "巨門"];
  // 正統安身主訣：子午安身鈴星宿
  const BODY_LORDS = ["鈴星", "天相", "天梁", "天同", "文昌", "天機", "鈴星", "天相", "天梁", "天同", "文昌", "天機"];

  function calculateZiWeiChart(params) {
    const {
      lunarYear,
      yearStemIdx,
      yearBranchIdx,
      month,
      day,
      hourBranchIdx,
      gender,
      gengMode = "tong_ji"
    } = params;

    const posMing = ((2 + (month - 1) - hourBranchIdx) % 12 + 12) % 12;
    const posShen = (2 + (month - 1) + hourBranchIdx) % 12;
    const stemYin = ((yearStemIdx % 5) * 2 + 2) % 10;
    const palaceStems = [];
    for (let b = 0; b < 12; b++) {
      const step = (b - 2 + 12) % 12;
      palaceStems[b] = (stemYin + step) % 10;
    }

    const mingStemIdx = palaceStems[posMing];
    const mingKey = STEMS[mingStemIdx] + BRANCHES[posMing];
    const bureauNum = NAYIN_BUREAU[mingKey] || 2;
    const bureauName = BUREAU_NAMES[bureauNum];

    const remainder = day % bureauNum;
    const x = remainder === 0 ? 0 : bureauNum - remainder;
    const q = (day + x) / bureauNum;
    const baseZiWei = 2 + (q - 1);
    let posZiWei = (x % 2 === 0) ? (baseZiWei + x) : (baseZiWei - x);
    posZiWei = ((posZiWei % 12) + 12) % 12;
    const posTianFu = ((4 - posZiWei) % 12 + 12) % 12;

    const palaces = Array.from({ length: 12 }, (_, b) => {
      const palaceOffset = (posMing - b + 12) % 12;
      return {
        branchIndex: b,
        branch: BRANCHES[b],
        stem: STEMS[palaceStems[b]],
        name: PALACE_NAMES[palaceOffset],
        isBody: b === posShen,
        majorStars: [],
        minorStars: [],
        shaStars: [],
        decadalStart: 0,
        decadalEnd: 0,
        decadalRange: ""
      };
    });

    ZIWEI_GROUP.forEach((star) => {
      const p = ((posZiWei + star.offset) % 12 + 12) % 12;
      palaces[p].majorStars.push(star.name);
    });

    TIANFU_GROUP.forEach((star) => {
      const p = (posTianFu + star.offset) % 12;
      palaces[p].majorStars.push(star.name);
    });

    const posZuoFu = (4 + (month - 1)) % 12;
    const posYouBi = ((10 - (month - 1)) % 12 + 12) % 12;
    palaces[posZuoFu].minorStars.push("左輔");
    palaces[posYouBi].minorStars.push("右弼");

    const posWenChang = ((10 - hourBranchIdx) % 12 + 12) % 12;
    const posWenQu = (4 + hourBranchIdx) % 12;
    palaces[posWenChang].minorStars.push("文昌");
    palaces[posWenQu].minorStars.push("文曲");

    palaces[KUI_MAP[yearStemIdx]].minorStars.push("天魁");
    palaces[YUE_MAP[yearStemIdx]].minorStars.push("天鉞");

    const posLuCun = LU_CUN_MAP[yearStemIdx];
    palaces[posLuCun].minorStars.push("祿存");
    palaces[(posLuCun + 1) % 12].shaStars.push("擎羊");
    palaces[((posLuCun - 1) % 12 + 12) % 12].shaStars.push("陀羅");

    const posDiKong = ((11 - hourBranchIdx) % 12 + 12) % 12;
    const posDiJie = (11 + hourBranchIdx) % 12;
    palaces[posDiKong].shaStars.push("地空");
    palaces[posDiJie].shaStars.push("地劫");

    let huoBase = 1;
    let lingBase = 3;
    if ([8, 0, 4].includes(yearBranchIdx)) { huoBase = 2; lingBase = 10; }
    else if ([5, 9, 1].includes(yearBranchIdx)) { huoBase = 3; lingBase = 10; }
    else if ([11, 3, 7].includes(yearBranchIdx)) { huoBase = 9; lingBase = 10; }
    palaces[(huoBase + hourBranchIdx) % 12].shaStars.push("火星");
    palaces[(lingBase + hourBranchIdx) % 12].shaStars.push("鈴星");

    let posTianMa = 8;
    if ([8, 0, 4].includes(yearBranchIdx)) posTianMa = 2;
    else if ([5, 9, 1].includes(yearBranchIdx)) posTianMa = 11;
    else if ([11, 3, 7].includes(yearBranchIdx)) posTianMa = 5;
    palaces[posTianMa].minorStars.push("天馬");

    const posHongLuan = ((3 - yearBranchIdx) % 12 + 12) % 12;
    const posTianXi = (posHongLuan + 6) % 12;
    palaces[posHongLuan].minorStars.push("紅鸞");
    palaces[posTianXi].minorStars.push("天喜");

    const sihuaTables = gengMode === "tong_ji" ? SIHUA_TABLES_TONG_JI : SIHUA_TABLES_ALT;
    const sihua = sihuaTables[yearStemIdx];

    const isYangYear = yearStemIdx % 2 === 0;
    const isClockwiseLimit = (gender === "M" && isYangYear) || (gender === "F" && !isYangYear);

    for (let k = 0; k < 12; k++) {
      const targetBranch = isClockwiseLimit ? (posMing + k) % 12 : ((posMing - k) % 12 + 12) % 12;
      const startAge = bureauNum + k * 10;
      const endAge = startAge + 9;
      palaces[targetBranch].decadalStart = startAge;
      palaces[targetBranch].decadalEnd = endAge;
      palaces[targetBranch].decadalRange = `${startAge}-${endAge}`;
    }

    return {
      meta: {
        gender: gender === "M" ? (isYangYear ? "陽男" : "陰男") : (isYangYear ? "陽女" : "陰女"),
        bureau: bureauName,
        bureauNum: bureauNum,
        isClockwiseLimit: isClockwiseLimit,
        lifeLord: LIFE_LORDS[posMing],
        bodyLord: BODY_LORDS[yearBranchIdx],
        sihua: sihua,
        lunarYear: lunarYear,
        yearStem: STEMS[yearStemIdx],
        yearBranch: BRANCHES[yearBranchIdx],
        month: month,
        day: day,
        hourBranch: BRANCHES[hourBranchIdx]
      },
      palaces: palaces,
      posMing: posMing,
      posShen: posShen
    };
  }

  /**
   * Compute chart directly from Gregorian input.
   * When hourOptionValue === 12 (子時 23:00-24:00), advances solar date by +1 day
   * and maps hour branch index to 0 (子).
   */
  function calculateZiWeiFromSolar(options) {
    const parsed = parseSolarDate(options.solarDateStr);
    if (!parsed) {
      throw new Error("Invalid Gregorian birth date.");
    }

    const hourVal = parseInt(options.hourOptionValue, 10);
    const isLateZi = hourVal === 12;
    const hourBranchIdx = isLateZi ? 0 : Math.min(11, Math.max(0, isNaN(hourVal) ? 0 : hourVal));
    const calcDate = isLateZi ? addSolarDays(parsed.year, parsed.month, parsed.day, 1) : parsed;

    // 1900-01-01 ~ 1900-01-30 edge guard: clamp to supported table minimum
    let effectiveCalcYear = calcDate.year;
    let effectiveCalcMonth = calcDate.month;
    let effectiveCalcDay = calcDate.day;
    if (effectiveCalcYear === 1900 && effectiveCalcMonth === 1 && effectiveCalcDay < 31) {
      effectiveCalcDay = 31;
    }

    const lunar = solarToLunar(effectiveCalcYear, effectiveCalcMonth, effectiveCalcDay);
    const offset = lunar.year - 1984;
    const yearStemIdx = ((offset % 10) + 10) % 10;
    const yearBranchIdx = ((offset % 12) + 12) % 12;

    const chart = calculateZiWeiChart({
      lunarYear: lunar.year,
      yearStemIdx: yearStemIdx,
      yearBranchIdx: yearBranchIdx,
      month: lunar.month,
      day: lunar.day,
      hourBranchIdx: hourBranchIdx,
      gender: options.gender === "M" ? "M" : "F",
      gengMode: "tong_ji"
    });

    // Preserve silent internal backend record fields without displaying them in UI
    chart.meta.solarDate = options.solarDateStr;
    chart.meta.isLateZi = isLateZi;
    chart.meta.rawLunarLeap = lunar.isLeap;
    chart.meta.rawLunarMonth = lunar.rawMonth;
    chart.meta.rawLunarYear = lunar.rawYear;

    return chart;
  }

  function getCurrentDynamicTagsContext(chart, refDate) {
    const now = refDate instanceof Date ? refDate : new Date();
    const nowYear = now.getFullYear();
    const nowMonth = now.getMonth() + 1;
    const nowDay = now.getDate();

    let refLunarYear = nowYear;
    try {
      refLunarYear = solarToLunar(nowYear, nowMonth, nowDay).year;
    } catch (e) {
      refLunarYear = nowYear;
    }

    const nominalAge = refLunarYear - chart.meta.lunarYear + 1;
    const targetYears = (nowMonth <= 6) ? [nowYear - 1, nowYear] : [nowYear, nowYear + 1];

    const flowYearByBranch = {};
    targetYears.forEach((yr) => {
      const bIdx = ((yr - 1984) % 12 + 12) % 12;
      if (!flowYearByBranch[bIdx]) flowYearByBranch[bIdx] = [];
      flowYearByBranch[bIdx].push(`${yr}流年`);
    });

    return { nominalAge, flowYearByBranch };
  }

  function matchComboKey(starsArr, natalData) {
    if (!starsArr || starsArr.length === 0 || !natalData) return null;
    if (starsArr.length === 1) {
      return natalData[starsArr[0]] ? starsArr[0] : null;
    }
    const k1 = starsArr[0] + starsArr[1];
    if (natalData[k1]) return k1;
    const k2 = starsArr[1] + starsArr[0];
    if (natalData[k2]) return k2;
    return natalData[starsArr[0]] ? starsArr[0] : null;
  }

  function resolveNatalPalaceCopy(chart, palaceName, natalData) {
    const targetP = chart.palaces.find((p) => p.name === palaceName) || chart.palaces[0];
    const oppBranch = (targetP.branchIndex + 6) % 12;
    const oppP = chart.palaces[oppBranch];

    const isEmpty = targetP.majorStars.length === 0;
    const usedStars = isEmpty ? oppP.majorStars : targetP.majorStars;
    const comboKey = matchComboKey(usedStars, natalData) || "天機";
    const borrowedLabel = isEmpty ? (usedStars.join("、") || "無主星") : "";

    const text = (natalData && natalData[comboKey] && natalData[comboKey][palaceName])
      ? natalData[comboKey][palaceName]
      : "點選任一宮位，即可檢視該宮位的專屬白話解析。";

    return { isEmpty, borrowedLabel, comboKey, text };
  }

  const ZiWeiCore = {
    STEMS,
    BRANCHES,
    PALACE_NAMES,
    PALACE_SUBTITLE_MAP,
    BRIGHTNESS_SYMBOL_MAP,
    BRIGHTNESS_MAP,
    NAYIN_BUREAU,
    BUREAU_NAMES,
    GRID_POSITIONS,
    solarToLunar,
    parseSolarDate,
    calculateZiWeiChart,
    calculateZiWeiFromSolar,
    getCurrentDynamicTagsContext,
    matchComboKey,
    resolveNatalPalaceCopy
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = ZiWeiCore;
  }
  if (global) {
    global.ZiWeiCore = ZiWeiCore;
  }
})(typeof window !== "undefined" ? window : globalThis);

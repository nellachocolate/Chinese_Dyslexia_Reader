/* ================================================================
   evolution.js  -  Chinese Dyslexia Reader  -  Character origin data
   ================================================================
   Starter set of pictographic characters (象形字). Each entry has a
   one- or two-sentence explanation in plain Chinese and a simplified,
   hand-drawn rendition of the oracle-bone (甲骨文) form as inline SVG.
   Loaded as a content script before content.js and exposed as
   globalThis.CDR_EVOLUTION. No network access, nothing fetched.

   Drawing conventions: viewBox 0 0 100 100, stroke only, round caps.
   ================================================================ */

(function () {
  "use strict";

  const S = (inner) =>
    '<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" fill="none" ' +
    'stroke="#3b2f2f" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    inner + "</svg>";

  globalThis.CDR_EVOLUTION = {
    "日": {
      meaning: "太阳",
      text: "画的是太阳：一个圆圈，中间一点。后来圆圈慢慢变成了方框。",
      svg: S('<rect x="24" y="24" width="52" height="52" rx="16"/><path d="M42 50h16"/>'),
    },
    "月": {
      meaning: "月亮",
      text: "画的是弯弯的月牙，中间再加一笔。",
      svg: S('<path d="M60 14Q18 50 60 86"/><path d="M60 14Q40 50 60 86"/><path d="M47 44l6 12"/>'),
    },
    "山": {
      meaning: "山",
      text: "三座山峰并排站着，中间的最高。",
      svg: S('<path d="M10 80 28 38 42 68 55 18 68 68 80 38 92 80"/><path d="M10 80h82"/>'),
    },
    "川": {
      meaning: "河流",
      text: "两边是河岸，中间是流动的河水。",
      svg: S('<path d="M30 14Q18 50 30 86"/><path d="M50 14Q62 32 50 50Q38 68 50 86"/><path d="M70 14Q82 50 70 86"/>'),
    },
    "水": {
      meaning: "水",
      text: "中间是弯弯的水流，两边是溅起来的水点。",
      svg: S('<path d="M50 10Q36 30 50 50Q64 70 50 90"/><path d="M30 28l-5 12"/><path d="M28 58l-5 12"/><path d="M70 24l5 12"/><path d="M72 54l5 12"/>'),
    },
    "火": {
      meaning: "火",
      text: "一团跳动的火苗，火舌向上。",
      svg: S('<path d="M16 84Q26 62 30 40Q36 56 45 60Q50 36 50 12Q50 36 55 60Q64 56 70 40Q74 62 84 84"/><path d="M16 84Q50 94 84 84"/>'),
    },
    "木": {
      meaning: "树",
      text: "一棵树：上面是树枝，下面是树根。",
      svg: S('<path d="M50 8v84"/><path d="M50 36Q36 26 26 12"/><path d="M50 36Q64 26 74 12"/><path d="M50 60Q36 72 24 88"/><path d="M50 60Q64 72 76 88"/>'),
    },
    "人": {
      meaning: "人",
      text: "一个人侧着身子站着，手臂向前伸。",
      svg: S('<path d="M60 10Q42 28 40 50Q38 70 30 90"/><path d="M46 42Q32 44 20 52"/>'),
    },
    "口": {
      meaning: "嘴",
      text: "张开的嘴巴。",
      svg: S('<path d="M26 34v30Q26 80 50 80Q74 80 74 64V34"/>'),
    },
    "目": {
      meaning: "眼睛",
      text: "一只眼睛：外面是眼眶，中间是眼珠。后来被竖了起来。",
      svg: S('<path d="M14 50Q50 18 86 50Q50 82 14 50Z"/><circle cx="50" cy="50" r="9" fill="#3b2f2f"/>'),
    },
    "雨": {
      meaning: "雨",
      text: "上面一横是天空，下面的点是落下来的雨。",
      svg: S('<path d="M14 24h72"/><path d="M26 36v10"/><path d="M42 42v10"/><path d="M58 36v10"/><path d="M74 42v10"/><path d="M34 60v10"/><path d="M50 66v10"/><path d="M66 60v10"/>'),
    },
    "田": {
      meaning: "农田",
      text: "方方正正的田地，中间的线是田埂。",
      svg: S('<rect x="18" y="22" width="64" height="56"/><path d="M50 22v56"/><path d="M18 50h64"/>'),
    },
    "牛": {
      meaning: "牛",
      text: "牛的头：上面两只角向上弯。",
      svg: S('<path d="M50 22v64"/><path d="M50 38Q36 32 24 14"/><path d="M50 38Q64 32 76 14"/><path d="M32 58h36"/>'),
    },
    "羊": {
      meaning: "羊",
      text: "羊的头：两只角向下弯。",
      svg: S('<path d="M50 28v58"/><path d="M50 32Q30 22 22 44"/><path d="M50 32Q70 22 78 44"/><path d="M34 60h32"/>'),
    },
    "鱼": {
      meaning: "鱼",
      text: "一条鱼：有头、有鳍、有尾巴，身上还有鳞片。",
      svg: S('<path d="M50 8Q24 44 50 78Q76 44 50 8Z"/><path d="M50 78l-12 14"/><path d="M50 78l12 14"/><path d="M38 30h24"/><path d="M38 42l24 16"/><path d="M62 42L38 58"/>'),
    },
    "鸟": {
      meaning: "鸟",
      text: "一只鸟侧着身子：尖尖的嘴、翅膀和爪子。",
      svg: S('<path d="M58 16Q72 18 72 28Q72 38 60 38"/><path d="M72 26l14-4"/><path d="M60 38Q40 46 36 68Q40 84 58 80Q74 74 72 56Q70 44 60 38"/><path d="M48 52Q60 56 64 68"/><path d="M46 82l-4 12"/><path d="M56 82l4 12"/>'),
    },
    "门": {
      meaning: "门",
      text: "两扇门板，装在门框上。",
      svg: S('<path d="M14 22h72"/><path d="M22 22v64"/><path d="M78 22v64"/><rect x="28" y="30" width="18" height="44"/><rect x="54" y="30" width="18" height="44"/>'),
    },
    "车": {
      meaning: "车",
      text: "从上面看一辆车：中间是车厢，两头是轮子。",
      svg: S('<path d="M12 50h76"/><ellipse cx="22" cy="50" rx="7" ry="22"/><ellipse cx="78" cy="50" rx="7" ry="22"/><rect x="40" y="38" width="20" height="24"/>'),
    },
    "手": {
      meaning: "手",
      text: "张开的手掌，五根手指。",
      svg: S('<path d="M50 92V56"/><path d="M50 56L22 26"/><path d="M50 56L36 14"/><path d="M50 56V10"/><path d="M50 56L64 14"/><path d="M50 56L78 26"/>'),
    },
    "心": {
      meaning: "心脏",
      text: "心脏的形状。",
      svg: S('<path d="M50 32Q36 10 22 28Q10 48 50 86Q90 48 78 28Q64 10 50 32"/><path d="M40 46Q50 56 60 46"/>'),
    },
    "女": {
      meaning: "女子",
      text: "一个人跪坐着，双手交叉放在身前。",
      svg: S('<path d="M56 12Q36 26 40 46Q38 68 30 88"/><path d="M40 46Q58 58 72 86"/><path d="M28 40Q50 56 72 42"/><path d="M30 54Q50 36 70 52"/>'),
    },
    "子": {
      meaning: "小孩",
      text: "一个小宝宝：大大的头，张开的手臂，腿裹在被子里。",
      svg: S('<circle cx="50" cy="24" r="13"/><path d="M50 37v52"/><path d="M24 50Q50 58 76 50"/>'),
    },
    "耳": {
      meaning: "耳朵",
      text: "一只耳朵的轮廓。",
      svg: S('<path d="M40 12Q16 40 30 70Q38 86 50 88"/><path d="M40 12Q52 8 46 22Q70 40 58 68Q54 80 50 88"/>'),
    },
    "禾": {
      meaning: "庄稼",
      text: "一株成熟的庄稼，穗子太重，弯下了头。",
      svg: S('<path d="M50 20v72"/><path d="M50 62Q36 74 24 88"/><path d="M50 62Q64 74 76 88"/><path d="M50 46Q36 36 24 28"/><path d="M50 46Q64 36 76 28"/><path d="M50 20Q60 6 72 16Q66 30 54 28"/>'),
    },
  };
})();

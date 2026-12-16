// Original, simple food drawings used when a restaurant or dish has no photo,
// so the app never shows broken images or borrowed pictures.
import { mediaUrl } from '../../lib/platform.ts';
import { useState } from 'react';

type Kind = 'biryani' | 'pizza' | 'burger' | 'dosa' | 'idli' | 'noodles' | 'thali' | 'curry' | 'salad' | 'dessert' | 'drink' | 'chai' | 'snack' | 'fries' | 'bread';

const RULES: [Kind, RegExp][] = [
  ['biryani', /biryani|pulao/i],
  ['pizza', /pizza|margherita|farmhouse|pepper chicken/i],
  ['burger', /burger/i],
  ['dosa', /dosa|uttapam|south indian/i],
  ['idli', /idli|vada(?! pav)|upma/i],
  ['noodles', /noodle|fried rice|manchurian|schezwan|spring roll|chinese|wok/i],
  ['fries', /fries/i],
  ['bread', /naan|roti|paratha|bread|kulcha/i],
  ['dessert', /cake|pastry|brownie|cookie|phirni|jamun|cheesecake|dessert|sweet|bakery|truffle|velvet|ice cream|kheer|halwa/i],
  ['chai', /chai|tea\b|coffee(?!.*cold)/i],
  ['drink', /shake|juice|cooler|buttermilk|lassi|cold coffee|beverage|drink|detox|soda/i],
  ['salad', /salad|bowl|sprout|quinoa|healthy/i],
  ['snack', /pav|chaat|puri|street|samosa|bhaji|kebab|tikka|chilli/i],
  ['thali', /thali|meal/i],
  ['curry', /dal|paneer|chicken|mutton|curry|masala|north indian|mughlai|seafood|fish/i],
];

export function artKind(...labels: string[]): Kind {
  for (const label of labels) {
    const rule = RULES.find(([, pattern]) => pattern.test(label));
    if (rule) return rule[0];
  }
  return 'thali';
}

const TINTS = ['#fff3d6', '#e3f2ec', '#fdeae2', '#e9f0fa', '#f2ecfa', '#fdeef3'];

function tintFor(text: string) {
  let hash = 0;
  for (const ch of text) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
  return TINTS[Math.abs(hash) % TINTS.length]!;
}

const Shadow = ({ rx = 46, cy = 98 }: { rx?: number; cy?: number }) => <ellipse cx="80" cy={cy} rx={rx} ry="7" fill="#17212b" opacity="0.1" />;

const Steam = ({ x }: { x: number }) => (
  <path d={`M${x} 30c-6-6 6-9 0-16`} fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" opacity="0.9" />
);

const Plate = ({ r = 46 }: { r?: number }) => (
  <>
    <circle cx="80" cy="60" r={r} fill="#fff" />
    <circle cx="80" cy="60" r={r - 7} fill="#f1f3f4" />
  </>
);

function Drawing({ kind }: { kind: Kind }) {
  switch (kind) {
    case 'biryani':
      return (
        <>
          <Shadow />
          <Steam x={66} />
          <Steam x={92} />
          <path d="M42 62c2-18 18-28 38-28s36 10 38 28z" fill="#f6c94d" />
          <g fill="#fff0bd">
            <ellipse cx="62" cy="48" rx="6" ry="2.4" transform="rotate(-20 62 48)" />
            <ellipse cx="88" cy="42" rx="6" ry="2.4" transform="rotate(15 88 42)" />
            <ellipse cx="102" cy="54" rx="6" ry="2.4" transform="rotate(-8 102 54)" />
          </g>
          <circle cx="74" cy="47" r="7" fill="#a8572a" />
          <circle cx="94" cy="53" r="6" fill="#b9642f" />
          <path d="M80 38c4-5 9-4 10-2-2 4-7 5-10 2z" fill="#2f8f4e" />
          <path d="M42 62h76c-1 22-17 34-38 34S43 84 42 62z" fill="#a4532d" />
          <rect x="36" y="58" width="88" height="9" rx="4.5" fill="#c46b3a" />
          <path d="M54 76c6 9 16 13 30 13" fill="none" stroke="#c46b3a" strokeWidth="3" strokeLinecap="round" />
        </>
      );
    case 'pizza':
      return (
        <>
          <Shadow cy={104} rx={40} />
          <circle cx="80" cy="60" r="45" fill="#e2a654" />
          <circle cx="80" cy="60" r="38" fill="#c9432c" />
          <circle cx="80" cy="60" r="34" fill="#f7cf5c" />
          <g fill="#b5351f">
            <circle cx="66" cy="45" r="7" />
            <circle cx="96" cy="50" r="7" />
            <circle cx="72" cy="74" r="7" />
            <circle cx="98" cy="74" r="5" />
          </g>
          <g fill="none" stroke="#3b2b2b" strokeWidth="3">
            <circle cx="84" cy="62" r="3" />
            <circle cx="60" cy="62" r="3" />
            <circle cx="86" cy="36" r="3" />
          </g>
          <g fill="#2f8f4e">
            <path d="M76 52c6-4 10-1 10 1-4 4-8 3-10-1z" />
            <path d="M86 82c5-5 10-3 10-1-3 4-7 4-10 1z" />
          </g>
          <path d="M80 15v90M35 60h90M48 28l64 64M112 28L48 92" stroke="#fff3c9" strokeWidth="1.6" opacity="0.8" />
        </>
      );
    case 'burger':
      return (
        <>
          <Shadow />
          <path d="M42 56c2-22 18-34 38-34s36 12 38 34z" fill="#e3a14e" />
          <g fill="#fff0c9">
            <ellipse cx="66" cy="36" rx="3.4" ry="2" />
            <ellipse cx="82" cy="30" rx="3.4" ry="2" />
            <ellipse cx="96" cy="40" rx="3.4" ry="2" />
            <ellipse cx="76" cy="44" rx="3.4" ry="2" />
          </g>
          <path d="M38 58c8-4 14 4 21 0s14 4 21 0 14 4 21 0 14 4 21 0v6c-7 5-14-2-21 2s-14-2-21 2-14-2-21 2-14-2-21-1z" fill="#4c9a52" />
          <rect x="44" y="65" width="72" height="6" rx="3" fill="#d9432f" />
          <path d="M42 71h76l-12 8-8-6-10 9-9-9z" fill="#f6c445" />
          <rect x="42" y="75" width="76" height="11" rx="5.5" fill="#6f3b23" />
          <path d="M45 87h70v3c0 6-4 9-10 9H55c-6 0-10-3-10-9z" fill="#e3a14e" />
        </>
      );
    case 'dosa':
      return (
        <>
          <Shadow cy={96} rx={62} />
          <ellipse cx="80" cy="72" rx="68" ry="26" fill="#fff" />
          <ellipse cx="80" cy="72" rx="58" ry="20" fill="#eef1f2" />
          <path d="M24 76L118 34c12-4 20 6 12 14L40 88c-10 4-20-6-16-12z" fill="#e8a53a" />
          <path d="M40 76l74-33M48 80l70-31M62 80l58-26" stroke="#c9801f" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="112" cy="76" r="12" fill="#d5dade" />
          <circle cx="112" cy="76" r="8.5" fill="#5f9e3f" />
          <circle cx="90" cy="84" r="11" fill="#d5dade" />
          <circle cx="90" cy="84" r="7.5" fill="#cf4a2e" />
        </>
      );
    case 'idli':
      return (
        <>
          <Shadow />
          <Plate />
          <g fill="#fff" stroke="#dfe3e6" strokeWidth="2">
            <circle cx="62" cy="50" r="17" />
            <circle cx="92" cy="46" r="17" />
            <circle cx="70" cy="76" r="17" />
          </g>
          <circle cx="102" cy="74" r="15" fill="#cfd6da" />
          <circle cx="102" cy="74" r="11" fill="#e08b2d" />
          <circle cx="99" cy="71" r="2" fill="#5f9e3f" />
        </>
      );
    case 'noodles':
      return (
        <>
          <Shadow />
          <path d="M94 18l-18 40M108 22L86 60" stroke="#a9713f" strokeWidth="4" strokeLinecap="round" />
          <path d="M46 56c6-14 16-6 20-12s14-6 18 0 16-4 20 2 10 4 10 10z" fill="#f4ce64" />
          <g fill="none" stroke="#dda935" strokeWidth="2.5" strokeLinecap="round">
            <path d="M52 54c6-8 12 4 18-4" />
            <path d="M76 52c6-10 14 2 20-6" />
          </g>
          <circle cx="68" cy="46" r="4" fill="#4c9a52" />
          <circle cx="90" cy="50" r="4" fill="#e8742c" />
          <path d="M42 56h76l-9 40c-1 3-3 5-6 5H57c-3 0-5-2-6-5z" fill="#c4392e" />
          <path d="M42 56h76l-3 12H45z" fill="#d9574a" />
          <circle cx="80" cy="82" r="10" fill="#fff3d6" />
          <path d="M74 82c4-6 8 6 12 0" fill="none" stroke="#c4392e" strokeWidth="2.4" strokeLinecap="round" />
        </>
      );
    case 'thali':
      return (
        <>
          <Shadow cy={106} rx={42} />
          <circle cx="80" cy="60" r="50" fill="#c9d1d6" />
          <circle cx="80" cy="60" r="45" fill="#e6ebee" />
          {(
            [
              [56, 36, '#e9b824'],
              [82, 28, '#d9622f'],
              [106, 40, '#4f9a48'],
              [112, 66, '#fbfbf8'],
            ] as const
          ).map(([x, y, color]) => (
            <g key={color}>
              <circle cx={x} cy={y} r="13" fill="#c2cbd1" />
              <circle cx={x} cy={y} r="10" fill={color} />
            </g>
          ))}
          <path d="M58 82c2-14 12-20 22-20s20 6 22 20z" fill="#fff" />
          <circle cx="50" cy="66" r="18" fill="#e7b96b" />
          <g fill="#b9833b">
            <circle cx="45" cy="60" r="2.4" />
            <circle cx="56" cy="70" r="3" />
            <circle cx="47" cy="74" r="1.8" />
          </g>
        </>
      );
    case 'curry':
      return (
        <>
          <Shadow />
          <Steam x={70} />
          <Steam x={90} />
          <path d="M34 56h82c-2 26-20 40-41 40S36 82 34 56z" fill="#2f4858" />
          <ellipse cx="75" cy="56" rx="41" ry="14" fill="#3d5a6c" />
          <ellipse cx="75" cy="56" rx="35" ry="10" fill="#d9662c" />
          <path d="M60 55c8-6 20 6 30-1" fill="none" stroke="#fbe3c4" strokeWidth="3" strokeLinecap="round" />
          <circle cx="64" cy="58" r="4" fill="#f4e3b2" />
          <circle cx="88" cy="58" r="4" fill="#f4e3b2" />
          <path d="M78 50c4-5 9-4 10-2-2 4-7 5-10 2z" fill="#3f9c52" />
          <path d="M112 70c22-8 36 12 26 24-8 10-30 8-32-2z" fill="#eabf72" />
          <g fill="#c08a42">
            <circle cx="120" cy="80" r="3" />
            <circle cx="131" cy="88" r="2.4" />
          </g>
        </>
      );
    case 'salad':
      return (
        <>
          <Shadow />
          <g fill="#4c9a52">
            <ellipse cx="62" cy="50" rx="20" ry="12" transform="rotate(-24 62 50)" />
            <ellipse cx="98" cy="48" rx="20" ry="12" transform="rotate(22 98 48)" />
          </g>
          <ellipse cx="80" cy="44" rx="18" ry="12" fill="#7cbb55" />
          <circle cx="68" cy="54" r="8" fill="#dc4b35" />
          <circle cx="95" cy="56" r="7" fill="#dc4b35" />
          <circle cx="82" cy="52" r="9" fill="#cfe8a8" stroke="#6aa84f" strokeWidth="2" />
          <path d="M36 60h88c-2 24-20 38-44 38S38 84 36 60z" fill="#f4f1ea" />
          <path d="M40 72c10 6 24 9 40 9s30-3 40-9" fill="none" stroke="#0e7c66" strokeWidth="4" />
        </>
      );
    case 'dessert':
      return (
        <>
          <Shadow cy={96} rx={52} />
          <ellipse cx="80" cy="88" rx="58" ry="14" fill="#fff" />
          <path d="M44 54l58-18 16 20z" fill="#7a4327" />
          <path d="M44 54l74 2v30l-74-4z" fill="#8d4f2e" />
          <path d="M44 64l74 2v6l-74-3z" fill="#fbe6cf" />
          <path d="M44 54l74 2v5c-10 8-12-4-22 1s-16 6-24 0-16 4-28-3z" fill="#5b2f1b" />
          <circle cx="94" cy="40" r="8" fill="#d8374a" />
          <path d="M95 33c2-7 6-10 10-10" fill="none" stroke="#3f8f4a" strokeWidth="2.5" strokeLinecap="round" />
        </>
      );
    case 'drink':
      return (
        <>
          <Shadow rx={30} cy={100} />
          <path d="M92 20L84 60" stroke="#c4392e" strokeWidth="6" strokeLinecap="round" />
          <path d="M58 36h44l-6 58c-.4 4-3 6-7 6H71c-4 0-6.600-2-7-6z" fill="#fff" opacity="0.85" />
          <path d="M61 52h38l-4.600 42c-.3 2.500-2 4-4.4 4H70c-2.400 0-4.100-1.500-4.400-4z" fill="#f08a2c" />
          <circle cx="104" cy="40" r="12" fill="#f6d548" />
          <circle cx="104" cy="40" r="8" fill="#fbe98e" />
          <path d="M104 32v16M96 40h16M98 34l12 12M110 34L98 46" stroke="#f6d548" strokeWidth="1.5" />
          <g fill="#fff" opacity="0.8">
            <rect x="70" y="60" width="10" height="10" rx="2" transform="rotate(12 75 65)" />
            <rect x="80" y="74" width="10" height="10" rx="2" transform="rotate(-14 85 79)" />
          </g>
        </>
      );
    case 'chai':
      return (
        <>
          <Shadow rx={30} cy={100} />
          <Steam x={72} />
          <Steam x={88} />
          <path d="M58 40h44l-7 56c-.4 3-2.4 4-5 4H70c-2.6 0-4.6-1-5-4z" fill="#eef4f6" />
          <path d="M61 52h38l-5.400 42c-.3 2-1.600 3-3.600 3H70c-2 0-3.300-1-3.600-3z" fill="#b9733a" />
          <path d="M61 52h38l-.7 6H61.7z" fill="#e8c9a2" />
          <path d="M66 62l3 30M94 62l-3 30M80 62v30" stroke="#fff" strokeWidth="2" opacity="0.35" />
        </>
      );
    case 'fries':
      return (
        <>
          <Shadow rx={36} cy={100} />
          <g fill="#f4c04a">
            <rect x="58" y="24" width="8" height="46" rx="2" transform="rotate(-14 62 47)" />
            <rect x="68" y="18" width="8" height="52" rx="2" transform="rotate(-4 72 44)" />
            <rect x="80" y="20" width="8" height="50" rx="2" transform="rotate(5 84 45)" />
            <rect x="91" y="24" width="8" height="46" rx="2" transform="rotate(14 95 47)" />
            <rect x="74" y="30" width="8" height="40" rx="2" />
          </g>
          <path d="M52 56c16 10 40 10 56 0l-8 40c-.5 3-3 5-6 5H66c-3 0-5.500-2-6-5z" fill="#c4392e" />
          <circle cx="80" cy="80" r="9" fill="#f7cf5c" />
        </>
      );
    case 'bread':
      return (
        <>
          <Shadow />
          <Plate />
          <path d="M50 66c-4-22 18-34 34-30s34 16 24 32-28 20-40 14-16-8-18-16z" fill="#edc377" />
          <g fill="#c18a41">
            <ellipse cx="66" cy="52" rx="6" ry="4" />
            <ellipse cx="90" cy="62" rx="7" ry="5" />
            <ellipse cx="72" cy="72" rx="4" ry="3" />
            <ellipse cx="92" cy="46" rx="4" ry="3" />
          </g>
          <g fill="#4c9a52">
            <circle cx="78" cy="58" r="2" />
            <circle cx="62" cy="64" r="2" />
            <circle cx="96" cy="56" r="2" />
          </g>
        </>
      );
    case 'snack':
      return (
        <>
          <Shadow cy={100} rx={58} />
          <rect x="22" y="40" width="116" height="56" rx="14" fill="#cbd3d8" />
          <rect x="27" y="45" width="106" height="46" rx="10" fill="#e8edef" />
          <circle cx="58" cy="68" r="21" fill="#b8c1c7" />
          <circle cx="58" cy="68" r="17" fill="#d25a2a" />
          <rect x="52" y="62" width="11" height="8" rx="2" fill="#f7d36b" />
          <circle cx="66" cy="74" r="2.500" fill="#4c9a52" />
          <circle cx="50" cy="76" r="2.500" fill="#4c9a52" />
          <path d="M86 56c2-12 40-12 42 0v8c0 4-3 6-6 6H92c-3 0-6-2-6-6z" fill="#e6a553" />
          <path d="M88 78c2-12 38-12 40 0v3c0 3-2 5-5 5H93c-3 0-5-2-5-5z" fill="#e6a553" />
        </>
      );
  }
}

/** Shows the uploaded photo, or a drawing picked from the name and cuisine. */
export function FoodArt({ src, name, hints = [], className = '' }: { src?: string; name: string; hints?: string[]; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (src && failed !== src) {
    // Uploaded photos live on the server; the phone apps need its full address.
    return <img className={`food-art ${className}`} src={mediaUrl(src)!} alt="" loading="lazy" decoding="async" onError={() => setFailed(src)} />;
  }
  return (
    <svg className={`food-art ${className}`} viewBox="0 0 160 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <rect width="160" height="120" fill={tintFor(name)} />
      <Drawing kind={artKind(name, ...hints)} />
    </svg>
  );
}

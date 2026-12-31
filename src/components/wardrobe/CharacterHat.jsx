import React from 'react';

const fabrics = {
  Pilot: ['#6593d5', '#172d55'],
  Cat: ['#9686b9', '#352e4e'],
  Chef: ['#ffffff', '#b7c9df'],
  Cowboy: ['#f2b276', '#864423'],
  Frog: ['#aff292', '#279467'],
  Graduate: ['#526581', '#152138'],
  Sailor: ['#ffffff', '#b8d5ff'],
  Bunny: ['#fff6fc', '#d4bace'],
  Builder: ['#ffe680', '#ee8206'],
  Magician: ['#7766b8', '#20173f'],
};

function Shape({ outfit }) {
  switch (outfit) {
    case 'Cat':
      return <>
        <path d="M24 58Q18 10 26 10Q34 10 53 43Q35 46 24 58Z" />
        <path d="M28 41L27 20L42 37Z" fill="#f5aac6" />
        <path d="M96 58Q102 10 94 10Q86 10 67 43Q85 46 96 58Z" />
        <path d="M92 41L93 20L78 37Z" fill="#f5aac6" />
      </>;
    case 'Bunny':
      return <>
        {[-1, 1].map(side => <g key={side} transform={`translate(${60 + side * 16} 26) rotate(${side * 17})`}>
          <ellipse rx="10" ry="22" />
          <ellipse cy="1" rx="5" ry="16" fill="#f49eb9" />
        </g>)}
        <path d="M27 51Q60 24 93 51Q60 34 27 51Z" />
      </>;
    case 'Frog':
      return <>
        {[38,82].map(x => <g key={x}>
          <circle cx={x} cy="25" r="13" />
          <circle cx={x} cy="24" r="8" fill="white" />
          <circle cx={x} cy="24" r="4.5" fill="#12362d" />
        </g>)}
        <path d="M20 52C24 12 96 12 100 52Q60 31 20 52Z" />
        <path d="M54 32Q60 38 66 32" stroke="#124c37" strokeWidth="2.5" fill="none" />
      </>;
    case 'Pilot':
      return <>
        <path d="M28 39L15 23Q60 -2 105 23L92 39Z" />
        <path d="M23 40Q60 27 97 40Q91 48 83 45Q60 40 37 45Q29 47 23 40" fill="#10182b" />
        <path d="M29 37Q60 27 91 37M46 22L60 26L74 22" stroke="#ffda84" strokeWidth="3" />
        <circle cx="60" cy="24" r="5" fill="#ffd36c" />
      </>;
    case 'Chef':
      return <>
        <path d="M32 46L30 33C8 29 19 3 42 13C48 0 72 0 78 13C101 3 112 29 90 33L88 46Q60 38 32 46" />
        <path d="M32 37Q60 30 88 37M43 25L45 34M77 25L75 34" stroke="#94acc9" strokeWidth="2" fill="none" />
      </>;
    case 'Cowboy':
      return <>
        <path d="M29 40L39 14Q42 9 53 14Q60 17 67 14Q78 9 81 14L91 40Z" />
        <path d="M34 28Q60 33 86 28L89 37H31Z" fill="#5a291b" />
        <path d="M11 28Q35 40 60 35Q85 40 109 28Q105 49 85 45Q60 40 35 45Q15 49 11 28Z" />
        <rect x="53" y="29" width="14" height="9" rx="3" fill="#ffcf75" />
      </>;
    case 'Graduate':
      return <>
        <path d="M32 24H88V46Q60 37 32 46Z" />
        <path d="M8 21L60 5L112 21L60 37Z" stroke="#899db9" />
        <path d="M60 21L98 29V46" fill="none" stroke="#ffc447" strokeWidth="3" />
        <path d="M98 40L93 54H103Z" fill="#ffc447" />
      </>;
    case 'Sailor':
      return <>
        <path d="M29 40L20 14Q60 24 100 14L91 40Z" />
        <path d="M28 34Q60 29 92 34V46Q60 38 28 46Z" fill="#254e94" />
        <circle cx="60" cy="26" r="3" fill="none" stroke="#254e94" strokeWidth="2" />
        <path d="M60 29V38M52 32Q60 44 68 32" fill="none" stroke="#254e94" strokeWidth="2.5" />
      </>;
    case 'Builder':
      return <>
        <path d="M24 42C24 0 96 0 96 42Z" />
        <path d="M52 34L54 10Q60 7 66 10L68 34M39 19L41 34M81 19L79 34" stroke="#ffda60" strokeWidth="4" />
        <path d="M17 40Q60 30 103 40V47Q60 38 17 47Z" />
      </>;
    case 'Magician':
      return <g transform="rotate(-8 60 40)">
        <path d="M35 41L29 10Q60 3 91 10L85 41Z" />
        <path d="M33 27Q60 23 87 27L85 37H35Z" fill="#ef4266" />
        <ellipse cx="60" cy="40" rx="43" ry="5" />
      </g>;
  }
}

export default function CharacterHat({ outfit, uid }) {
  const colors = fabrics[outfit];
  if (!Array.isArray(colors)) return null;
  return (
    <g fill={`url(#fabric_${uid})`} stroke="#ffffff40" strokeLinejoin="round" strokeLinecap="round">
      <defs>
        <linearGradient id={`fabric_${uid}`} x2="25%" y2="100%">
          <stop stopColor={colors[0]} />
          <stop offset="1" stopColor={colors[1]} />
        </linearGradient>
      </defs>
      <Shape outfit={outfit} />
    </g>
  );
}

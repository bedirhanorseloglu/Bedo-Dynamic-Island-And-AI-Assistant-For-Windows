import React from 'react';

const red = '#ed354c';
const gold = '#ffd375';
const green = '#079665';

function Band({ colors }) {
  return colors.map((color, i) => (
      <path key={i} d="M23 50Q60 34 97 50" transform={`translate(0 ${-i * 4})`}
      stroke={color} strokeWidth="4.4" fill="none" />
  ));
}

function Flower({ color, count, center }) {
  return <g transform="translate(82 32)">
    <path d="M4 0Q6 -19 23 -15Q21 0 4 0" fill={green} />
    {Array.from({ length: count }, (_, i) => (
      <ellipse key={i} cy="-7" rx={count === 4 ? 10 : 6} ry="9"
        transform={`rotate(${i * 360 / count + 25})`} fill={color} stroke="#850b292e" />
    ))}
    <circle r="6" fill={center} />
  </g>;
}

function Motif({ id }) {
  switch (id) {
    case 'TrCarnation':
      return <><Band colors={['#4e5561', '#222733']} /><Flower count={10} color="#cf1c3e" center="#a60d29" /></>;
    case 'TrBalloons':
      return <>
        <Band colors={[red, 'white']} />
        {[[28,23,red],[52,21,'#fafaff'],[40,15,'#ff475a']].map(([x,y,color]) =>
          <g key={x}>
            <path d={`M${x} ${y}L39 40`} stroke="#fbd1cf" strokeWidth="1.6" />
            <ellipse cx={x} cy={y} rx="9" ry="11" fill={color} />
            <ellipse cx={x-3} cy={y-4} rx="2" ry="3" fill="#ffffffac" />
          </g>)}
      </>;
    case 'TrSport':
      return <>
        <path d="M88 36L110 25L105 37L114 45L87 42" fill={red} />
        <Band colors={[red,'white',red]} />
        <path d="M57 27L46 41H57L54 48L74 32H63L69 27Z" fill="#c91535" stroke="white" />
      </>;
    case 'TrLaurel':
      return <>
        {[-1,1].map(side => <g key={side} transform={`translate(60 41) scale(${side} 1)`}>
          <path d="M0 0Q29 0 39 -22" stroke={gold} strokeWidth="3" fill="none" />
          {[0,1,2,3].map(i => <g key={i} transform={`translate(${9+i*8} ${-i*i*1.5}) rotate(${-i*14})`}>
            <path d="M0 0Q-8 -6 -4 -14Q4 -9 0 0" fill={gold} />
            <path d="M0 0Q8 -4 13 2Q5 7 0 0" fill="#d79a35" />
          </g>)}
        </g>)}
        <circle cx="60" cy="39" r="6" fill={red} stroke={gold} strokeWidth="2" />
      </>;
    case 'UsHarvest':
      return <>
        <path d="M58 22Q54 8 65 5" stroke="#80a84d" strokeWidth="6" fill="none" />
        {[-2,-1,0,1,2].map(i => <ellipse key={i} cx={60+i*11} cy="28" rx="13" ry={17-Math.abs(i)*2} fill="#ff9128" stroke="#cb541b" strokeWidth="2" />)}
        <path d="M24 44Q60 29 96 44" stroke="#77412b" strokeWidth="6" fill="none" />
      </>;
    case 'GbFire':
      return <>
        <path d="M35 44Q23 32 41 14L46 29Q59 19 55 3Q73 10 73 28L83 16Q98 34 83 44Z" fill="#fa5425" />
        <path d="M45 42L49 31L54 36L63 19L75 42Z" fill="#ffce4b" />
        <Band colors={['#713c2a','#b26034']} />
      </>;
    case 'GbPoppy':
      return <><Band colors={['#202935','#545d6c']} /><Flower count={4} color={red} center="#15161b" /></>;
    case 'FrMusic':
      return <>
        <Band colors={['#233c97','white',red]} />
        <path d="M42 31V14L76 7V24" stroke="#4067e5" strokeWidth="5" fill="none" />
        <path d="M40 13L78 6V14L40 21" fill="#6992ff" />
        <ellipse cx="36" cy="31" rx="9" ry="6" fill="#507fed" />
        <ellipse cx="70" cy="25" rx="9" ry="6" fill={red} />
      </>;
    case 'DeWorker':
      return <>
        <path d="M25 42Q27 11 60 11Q93 11 95 42" fill="#404758" />
        <path d="M52 33L54 9H66L68 33" fill="#7e889a" />
        <Band colors={[gold, red, '#161927']} />
      </>;
    case 'JpKabuto':
      return <>
        <path d="M15 55L29 30Q60 -8 91 30L105 55Q60 33 15 55" fill="#25416a" stroke="#d6423f" strokeWidth="3" />
        <path d="M16 5Q46 30 60 25Q74 30 104 5Q94 35 60 41Q26 35 16 5" fill={gold} />
        <circle cx="60" cy="32" r="8" fill="#cb2630" stroke={gold} strokeWidth="2" />
      </>;
    case 'BrVisor':
      return <>
        <path d="M24 44L28 23Q60 15 92 23L96 44" fill={green} />
        <path d="M21 39Q60 31 99 39L109 46Q60 39 15 46" fill="#ffd43f" />
        <path d="M43 30L60 20L77 30L60 40Z" fill={gold} />
        <circle cx="60" cy="30" r="7" fill="#204aa1" />
        <path d="M54 28Q61 28 66 33" stroke="white" strokeWidth="2" fill="none" />
      </>;
    case 'BrStraw':
      return <>
        <path d="M31 39L38 14Q60 6 82 14L89 39" fill="#e7a957" />
        <path d="M35 26H85L88 35H32" fill="#e64233" />
        <ellipse cx="60" cy="39" rx="48" ry="6" fill={gold} />
        <path d="M19 42L15 47M31 43L29 48M89 43L91 48M101 42L105 47" stroke={gold} strokeWidth="3" />
      </>;
    case 'CaMaple':
      return <>
        <path d="M25 45Q25 10 60 10Q95 10 95 45" fill="#d5233f" />
        <circle cx="60" cy="9" r="7" fill="white" />
        <Band colors={['#cd1935',red]} />
        <path d="M60 15L65 24L71 21L69 29L76 28L67 36H61V41H59V36H53L44 28L51 29L49 21L55 24Z" fill="white" />
      </>;
    case 'ItCockade':
      return <>
        <Band colors={[red,'white',green]} />
        <g transform="translate(80 29)">
          {Array.from({length:12},(_,i)=><ellipse key={i} cy="-10" rx="5" ry="7" fill={red} transform={`rotate(${30*i})`} />)}
          <circle r="11" fill="white" /><circle r="7" fill={green} />
        </g>
      </>;
    case 'MxBell':
      return <>
        <Band colors={[red,'white',green]} />
        <circle cx="60" cy="37" r="6" fill="#bd7430" />
        <path d="M42 34Q48 30 48 21C48 5 72 5 72 21Q72 30 78 34Z" fill={gold} stroke="#d18b33" strokeWidth="2" />
        <circle cx="60" cy="9" r="4" fill={gold} />
      </>;
    case 'InWheel':
      return <>
        <Band colors={['#118044','white','#ff9632']} />
        <g transform="translate(60 30)" stroke="#203c9d">
          <circle r="13" fill="white" strokeWidth="2.5" />
          {Array.from({length:12},(_,i)=><path key={i} d="M0 -12V12" transform={`rotate(${15*i})`} />)}
          <circle r="3" fill="#203c9d" />
        </g>
      </>;
  }
}

export default function RegionalAccessory({ outfit }) {
  return <g strokeLinecap="round" strokeLinejoin="round"><Motif id={outfit} /></g>;
}

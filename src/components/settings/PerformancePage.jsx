import React,{useEffect,useState} from 'react';
import {Check,Cpu,Leaf,MemoryStick,RefreshCw,SlidersHorizontal} from 'lucide-react';
import {recommendProfile} from '../../performance/profile.mjs';
import './performance-page.css';

export default function PerformancePage({settings,updateSetting,langCode}){
  const l=(tr,en)=>langCode==='tr'?tr:en;
  const [info,setInfo]=useState(null);
  const [loading,setLoading]=useState(true);
  const [version,refresh]=useState(0);
  useEffect(()=>{
    let active=true;
    setLoading(true);
    async function load(){
      let snapshot=null;
      try{snapshot=await window.twocode?.getPerformanceHardware?.();}catch{}
      if(active){setInfo(snapshot);setLoading(false);}
    }
    load();
    return ()=>{active=false;};
  },[version]);
  const rec=recommendProfile(info);
  const selected=settings.performanceProfile==='saver'?'saver':'balanced';
  const gb=n=>(n/1024).toLocaleString(langCode==='tr'?'tr-TR':'en-US',{maximumFractionDigits:1})+' GB';
  const profiles=[
    ['balanced',SlidersHorizontal,l('Dengeli','Balanced'),l('Ada kapandıktan sonra içeriği 15 saniye hazır tutar. Müzik çubuklarını 30 kare/sn ile sınırlar.','Keeps content ready for 15 seconds after the Island closes. Limits the equalizer to 30 fps.')],
    ['saver',Leaf,l('Tasarruf','Saver'),l('Kapalı adanın içeriğini 3 saniye sonra bellekten kaldırır. Müzik çubuklarını 20 kare/sn ile sınırlar.','Releases content 3 seconds after the Island closes. Limits the equalizer to 20 fps.')]
  ];
  const reason=rec?.reason==='memory'?l('8 GB veya daha az RAM ile diğer uygulamalara daha fazla alan bırakmak için Tasarruf önerilir.','With 8 GB of RAM or less, Saver leaves more room for other apps.'):
    rec?.reason==='processor'?l('4 veya daha az mantıksal işlemcide arka plan yükünü azaltmak için Tasarruf önerilir.','With four logical processors or fewer, Saver reduces background work.'):
    l('Bellek ve işlemci kapasiten için Dengeli profilini öneriyoruz.','We recommend Balanced for your memory and processor capacity.');
  return <div className="settings-page-body performance-page">
    <section className="settings-card hardware-panel" aria-busy={loading}>
      <header><strong>{l('Bu bilgisayar','This computer')}</strong>
        <button type="button" disabled={loading} aria-label={l('Sistem bilgilerini yenile','Refresh system information')} onClick={()=>refresh(v=>v+1)}><RefreshCw size={15}/></button>
      </header>
      {rec?<><div className="hardware-row"><Cpu size={18}/><div>
        <strong>{info.processor || l('İşlemci','Processor')}</strong>
        <span>{info.threads} {l('mantıksal işlemci','logical processors')}</span>
      </div></div>
      <div className="hardware-row"><MemoryStick size={18}/><div>
        <strong>{gb(info.totalMiB)} RAM</strong>
        <span>{l('Kullanılabilir','Available now')} {gb(info.availableMiB)}</span>
      </div><meter min={0} max={info.totalMiB} value={info.totalMiB-info.availableMiB} aria-label={l('Kullanılan sistem belleği','System memory in use')}/></div></>:
      <p role="status">{loading?l('Sistem bilgileri okunuyor…','Reading system information…'):l('Sistem bilgileri alınamadı. Profili kendin seçebilirsin.','System information unavailable. You can still choose a profile.')}</p>}
    </section>
    <div className="profile-intro"><strong>{l('Performans profili','Performance profile')}</strong>
      {rec&&<p>{reason}</p>}
    </div>
    <div className="profile-options" role="group" aria-label={l('Performans profili','Performance profile')}>
      {profiles.map(([id,Icon,title,detail])=><button type="button" key={id}
        aria-pressed={selected===id} onClick={()=>{if(id!==selected)updateSetting({performanceProfile:id});}}>
        <span><Icon size={17}/>{title}
          {rec?.id===id&&<small>{l('Önerilen','Recommended')}</small>}
          {selected===id&&<Check size={17}/>}
        </span>
        <p>{detail}</p>
      </button>)}
    </div>
    <p className="profile-note">{l('Ambiyans aydınlatması her iki profilde de açık kalır. Tasarruf, ada kapalıyken yapay zekâ geçmişini daha seyrek kontrol eder.','Ambient lighting stays on in both profiles. Saver checks AI history less often while the Island is closed.')}</p>
  </div>;
}

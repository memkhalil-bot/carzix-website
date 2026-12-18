import { Menu, Globe, Bell, ChevronDown, LogOut, User } from 'lucide-react';
import { useState, useRef, useEffect } from 'react';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { t } from '../../i18n';

interface Props {
  title: string;
  onMenuClick: () => void;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
}

export function TopBar({ title, onMenuClick, icon, actions }: Props) {
  const { setLang, isAr, lang } = useLang();
  const { employee, user, signOut } = useAuth();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const [noticeOpen,setNoticeOpen]=useState(false);
  const [notices,setNotices]=useState<{key:string;ar:string;en:string;href:string}[]>([]);
  const [selected,setSelected]=useState<string[]>([]);
  const [noticeError,setNoticeError]=useState(false);
  const [noticeBusy,setNoticeBusy]=useState(false);
  const manager=employee?.roles.some(r=>r==='owner'||r==='admin')??false;
  const rep=employee?.roles.includes('sales_rep')??false;
  useEffect(()=>{
    let active=true;
    if(!user?.id||!employee?.id){setNotices([]);return;}
    const load=async()=>{
      const events:{key:string;ar:string;en:string;href:string}[]=[];
      if(manager){
        const [p,c]=await Promise.all([supabase.from('payment_submissions').select('id,reference_number,status,updated_at').in('status',['pending','verified']).order('updated_at',{ascending:false}).limit(50),supabase.from('daily_closings').select('id,closing_date,updated_at').eq('status','submitted').order('updated_at',{ascending:false}).limit(50)]);
        if(p.error||c.error)throw p.error??c.error;
        for(const x of p.data??[])events.push({key:'payment:'+x.id+':'+x.status+':'+x.updated_at,ar:'دفعة تحتاج مراجعة: '+x.reference_number,en:'Payment requires review: '+x.reference_number,href:'/erp/sales/payments'});
        for(const x of c.data??[])events.push({key:'closing:'+x.id+':'+x.updated_at,ar:'إغلاق يومي ينتظر الاعتماد: '+x.closing_date,en:'Daily close pending approval: '+x.closing_date,href:'/erp/field-sales/daily-closing'});
      }else if(rep){
        const c=await supabase.from('daily_closings').select('id,closing_date,updated_at').eq('employee_id',employee.id).eq('status','approved').order('updated_at',{ascending:false}).limit(50);
        if(c.error)throw c.error;
        for(const x of c.data??[])events.push({key:'approved:'+x.id+':'+x.updated_at,ar:'تم اعتماد الإغلاق: '+x.closing_date,en:'Daily close approved: '+x.closing_date,href:'/erp/field-sales/daily-closing'});
      }
      const keys=events.map(e=>e.key);
      const dismissed=keys.length?await supabase.from('erp_notification_dismissals').select('event_key').eq('user_id',user.id).in('event_key',keys):{data:[],error:null};
      if(dismissed.error)throw dismissed.error;
      const hidden=new Set((dismissed.data??[]).map(x=>x.event_key));
      if(active){setNotices(events.filter(e=>!hidden.has(e.key)));setNoticeError(false);}
    };
    const refresh=()=>void load().catch(()=>{if(active)setNoticeError(true);});
    refresh();const timer=setInterval(refresh,60000);
    return()=>{active=false;clearInterval(timer);};
  },[user?.id,employee?.id,manager,rep]);
  const dismiss=async(keys:string[])=>{
    if(!user?.id||!keys.length||noticeBusy)return;
    setNoticeBusy(true);
    try{
      const {error}=await supabase.from('erp_notification_dismissals').upsert(keys.map(event_key=>({user_id:user.id,event_key})),{onConflict:'user_id,event_key',ignoreDuplicates:true});
      if(error)throw error;
      setNotices(old=>old.filter(n=>!keys.includes(n.key)));setSelected([]);setNoticeError(false);
    }catch{setNoticeError(true);}finally{setNoticeBusy(false);}
  };

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    if (dropdownOpen) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [dropdownOpen]);

  const displayName = isAr
    ? (employee?.full_name_ar || employee?.full_name || '—')
    : (employee?.full_name || '—');

  const initials = (employee?.full_name || '?')
    .split(' ')
    .slice(0, 2)
    .map(w => w[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <header className="sticky top-0 z-10 h-16 flex items-center justify-between px-4 bg-white dark:bg-gray-900 border-b border-gray-100 dark:border-gray-700/50">
      {/* Left: menu + title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onMenuClick}
          className="lg:hidden p-2 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 flex-shrink-0"
        >
          <Menu size={20} />
        </button>
        {icon && <span className="text-gray-400 flex-shrink-0">{icon}</span>}
        <h1 className="text-base font-semibold text-gray-900 dark:text-white truncate">{title}</h1>
      </div>

      {/* Right: actions + lang toggle + notifications + user dropdown */}
      <div className="flex items-center gap-1">
        {actions}

        {/* Language toggle */}
        <button
          onClick={() => setLang(isAr ? 'en' : 'ar')}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          title="Toggle language"
        >
          <Globe size={15} />
          <span className="font-medium text-xs">{isAr ? 'EN' : 'عربي'}</span>
        </button>

        <div className="relative">
          <button type="button" aria-expanded={noticeOpen} onClick={()=>setNoticeOpen(v=>!v)} className="relative p-2 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800" title={isAr?'الإشعارات':'Notifications'}>
            <Bell size={18}/>{notices.length>0&&<span className="absolute top-0 end-0 rounded-full bg-red-600 text-white text-[10px] px-1">{notices.length}</span>}
          </button>
          {noticeOpen&&<div className="absolute end-0 mt-2 w-72 sm:w-96 max-h-[70vh] overflow-auto z-50 rounded-xl shadow-lg border border-erp-border bg-white text-gray-900 p-3">
            <div className="flex items-center justify-between mb-3"><strong>{isAr?'الإشعارات':'Notifications'}</strong><button type="button" onClick={()=>setNoticeOpen(false)} aria-label={isAr?'إغلاق':'Close'}>×</button></div>
            {noticeError&&<p role="alert" className="text-xs text-red-700">{isAr?'تعذر تحديث الإشعارات.':'Unable to refresh notifications.'}</p>}
            <div className="flex gap-2 flex-wrap mb-2"><button type="button" disabled={noticeBusy||!selected.length} onClick={()=>void dismiss(selected)} className="text-xs text-red-700 disabled:opacity-40">{isAr?'مسح المحدد':'Clear selected'}</button><button type="button" disabled={noticeBusy||!notices.length} onClick={()=>void dismiss(notices.map(n=>n.key))} className="text-xs text-red-700 disabled:opacity-40">{isAr?'مسح الكل':'Clear all'}</button></div>
            {notices.length===0&&!noticeError?<p className="text-sm text-gray-500">{isAr?'لا توجد إشعارات جديدة.':'No new notifications.'}</p>:notices.map(n=><div key={n.key} className="flex items-start gap-2 p-2 border-t"><input type="checkbox" aria-label={isAr?'تحديد الإشعار':'Select notification'} checked={selected.includes(n.key)} onChange={e=>setSelected(old=>e.target.checked?[...old,n.key]:old.filter(k=>k!==n.key))}/><a className="text-sm text-erp-primary hover:underline" href={n.href}>{isAr?n.ar:n.en}</a></div>)}
          </div>}
        </div>

        {/* User dropdown */}
        {employee && (
          <div className="relative" ref={dropdownRef}>
            <button
              onClick={() => setDropdownOpen(v => !v)}
              className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            >
              {/* Avatar */}
              {employee.avatar_url ? (
                <img src={employee.avatar_url} alt={displayName}
                  className="w-7 h-7 rounded-full object-cover" />
              ) : (
                <div className="w-7 h-7 rounded-full bg-erp-primary text-white text-xs font-bold flex items-center justify-center select-none">
                  {initials}
                </div>
              )}
              <div className="hidden sm:flex flex-col items-start">
                <span className="text-sm font-medium text-gray-900 dark:text-white leading-tight max-w-[120px] truncate">
                  {displayName}
                </span>
              </div>
              <ChevronDown size={14} className="text-gray-400 hidden sm:block" />
            </button>

            {dropdownOpen && (
              <div className="absolute end-0 mt-1 w-56 bg-white dark:bg-gray-900 border border-erp-border dark:border-gray-700 rounded-xl shadow-lg z-50 py-1">
                {/* Identity block */}
                <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700">
                  <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">{displayName}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{employee.email}</p>
                  {employee.job_title && (
                    <p className="text-xs text-gray-400 mt-0.5">{employee.job_title}</p>
                  )}
                </div>

                {/* Sign out */}
                <button
                  onClick={() => { setDropdownOpen(false); signOut(); }}
                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                >
                  <LogOut size={15} />
                  {t('auth.signOut', lang)}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Fallback if no employee loaded */}
        {!employee && (
          <div className="w-7 h-7 rounded-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center">
            <User size={14} className="text-gray-400" />
          </div>
        )}
      </div>
    </header>
  );
}

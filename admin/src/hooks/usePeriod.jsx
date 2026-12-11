import {useState} from 'react';
import {DateRangeControls} from '../admin/AdminPresentation.jsx';

export function usePeriod(){
 const today=new Date().toISOString().slice(0,10);
 const [range,setRange]=useState('30d'),[customStart,setCustomStart]=useState(today),[customEnd,setCustomEnd]=useState(today);
 const params=range==='custom'?{dateFrom:customStart,dateTo:customEnd}:{range};
 return {params,control:<DateRangeControls {...{range,setRange,customStart,setCustomStart,customEnd,setCustomEnd}}/>};
}

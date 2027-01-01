import {useLayoutEffect,useRef,useState} from 'react';
import {capturePosition,restorePosition} from '../../drop/transferPosition.mjs';

export function useTransferPosition(memory){
  const list=useRef(null);
  const initial=useRef(memory?.current);
  const [filter,setFilter]=useState(initial.current?.filter ?? 'all');
  const [query,setQuery]=useState(initial.current?.query ?? '');
  const [searching,setSearching]=useState(initial.current?.searching ?? false);
  const restoring=useRef(initial.current);

  function remember(rows,id){
    if(!memory || !list.current || !rows?.length)return;
    const {scrollTop,scrollHeight}=list.current;
    if(!scrollHeight)return;
    const top=scrollTop*rows.length/scrollHeight;
    memory.current={filter,query,searching,...capturePosition(rows,top,id)};
  }

  function restore(rows){
    if(!restoring.current || !rows?.length || !list.current)return;
    const node=list.current;
    if(!node.clientHeight)return;
    node.scrollTop=restorePosition(rows,restoring.current)*node.scrollHeight/rows.length;
    restoring.current=null;
  }

  useLayoutEffect(()=>{
    if(!memory)return;
    if(restoring.current && (filter!==restoring.current.filter ||
       query!==restoring.current.query || searching!==restoring.current.searching)){
      restoring.current=null;
    }
    if(!restoring.current)memory.current={filter,query,searching};
  },[filter,query,searching,memory]);

  return {list,remember,restore,filter,setFilter,query,setQuery,searching,setSearching};
}

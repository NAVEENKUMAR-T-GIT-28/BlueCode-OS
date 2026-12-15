"use client";
import {session} from "../../shared/api/session.js";
export function useAuth(){return {passive:true,loading:false,data:undefined,error:null,refresh:async()=>{throw Error("Live API access is disabled");},logout:async()=>session.clear()};}

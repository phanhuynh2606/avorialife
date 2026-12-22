"use client";
import { useEffect, useState } from "react";
import { createGameBridge } from "@avoria/game-client/bridge";
import { PlayPhone } from "../../../components/play/PlayPhone";
import { ShipperBoardSchema, ShipperOfferSchema, type RideDestination } from "@avoria/contracts";

const now = new Date().toISOString();
const deadline = new Date(Date.now() + 3600000).toISOString();
const offer = ShipperOfferSchema.parse({
 id:"4fc692c3-2704-40c5-9462-c1945ffae3a4", kind:"AGRI", minVehicleTier:"bicycle",
 vip:false, mission:1, pickupPoi:"tiem_xe_dap", dropoffPoi:"cong_vien", distanceM:320, durationSeconds:90,
 item:{ code:"wheat", name:"Bao rau cho chuyến đầu tiên", quantity:1 },
 goodsSource:"MERCHANT", rewardXu:220, xp:10, reputation:5,
 customer:{code:"fixture", name:"Khách quen ở Văn phòng Phường", greeting:"Nhờ con đem rau tới sớm giúp bác nhé."}
});
const createBoard = () => ShipperBoardSchema.parse({
 serverNow:now, shift:new URLSearchParams(location.search).has("off") ? null : {id:"fixture",startedAt:now,endedAt:null,completedOrders:2,fareXu:500,tipXu:25},
 career:{completed:4,tier:0,tiers:[10,25,50,100,200],regularAfter:5,customers:[{code:"fixture",name:"Khách quen ở Văn phòng Phường",deliveries:4}]},
 unlockLevel:5,motorbikeUnlockLevel:18,carUnlockLevel:18,unlocked:true,hasVehicle:true,canCarryPassenger:false,reputation:0,vipReputation:100,
 averageRating:null,vipMinRating:4.5,rank:"NORMAL",completedToday:0,farePct:1,fareTiers:[],
 registered:true,gearIssued:true,practice:{step:4,holdSeconds:3,maxSpeed:.5},onboarding:{mission:1,streak:0,canDrivePassengerMission:false,cargoBoxSkin:null},
 paused:false,vehicleClass:"BIKE",requiredClass:"BIKE",licenses:[],registrationFeeXu:100,rankUpFeeXu:{MOTO:500,CAR:1200},
 firstTripCompleted:false,firstTripReward:{xu:200,xp:50,reputation:20},cooldownUntil:null,refreshAt:null,offers:[offer],
 active:new URLSearchParams(location.search).has("active") ? {...offer,status:"ACTIVE",pickedUp:false,deadlineAt:deadline} : null,
});
export default function PhoneQa() {
 const [bridge] = useState(createGameBridge);
 const [board, setBoard] = useState<ReturnType<typeof createBoard> | null>(null);
 const [target, setTarget] = useState<string | null>(null);
 const [destination, setDestination] = useState<RideDestination | null>(null);
 useEffect(() => setBoard(createBoard()), []);
 const noop = () => {};
 const asyncNoop = async () => {};
 if (!board) return null;
 const rideEnabled = new URLSearchParams(location.search).has("ride");
 const unavailable = async () => ({ ok: false as const, error: "Dữ liệu kiểm thử." });
 return <PlayPhone
   bridge={bridge} inCity level={12} targetCode={target} onTargetCodeChange={setTarget}
   onNotice={noop} onClose={noop} badges={{events:2,farm:1,order:0}} crabBadge
   daily={{
     day: now.slice(0, 10), tutorial: [], side: [], story: null, plotMilestones: [], plotCount: 1,
     daily: { code: "fixture", quests: [
       { code: "fixture", name: "Thu hoạch cây ở vườn nhà", progress: 2, target: 5, done: false, rewardXu: 0, claimable: false, claimed: false },
     ], rerollsLeft: 0, rewardXu: 0, claimable: false, claimed: false },
   }}
   ride={rideEnabled ? {
     client: { rideQuote: unavailable, rideBook: unavailable, rideCancel: unavailable },
     ride: null, mapDestination: destination, onBooked: noop,
   } : undefined}
   onRideDestination={setDestination}
   profile={{id:"fixture",level:12,gold:"1200560",gems:125,tickets:48}} pets={[]}
   crab={{board,clockOffset:0,offer:board.active ? null : {offer,fareXu:220,expiresAt:deadline,serverNow:now},bag:[],onOfferAnswered:noop,loadError:"",inCity:true,level:12,onRefresh:asyncNoop,onChanged:noop,onToast:noop}}
   garage={{state:{active:null,vehicles:[]},inCity:true,selectionBlock:null,onChanged:noop,onDriveToCity:noop,onToast:noop}}
   onChanged={noop}
 />;
}

// id, name, target, unit, points, unlockAt, camera view, tip
(function(g){const M=[
['pushup','Push-up',10,'reps',50,0,'side','Body straight, chest down, arms fully locked at the top.'],
['knee','Knee push-up',15,'reps',30,0,'side','Knees on the floor, hips in line.'],
['squat','Squat',20,'reps',40,0,'side','Go to thigh level, then stand tall.'],
['plank','Plank',45,'sec',60,0,'side','Hold a straight line.'],
['lunge','Lunge',16,'reps',50,50,'side','Both knees bend, then stand.'],
['wide','Wide push-up',10,'reps',60,80,'front','Face the camera, hands far apart.'],
['incline','Decline push-up',8,'reps',80,150,'side','Feet raised on a bench.'],
['diamond','Diamond push-up',8,'reps',90,200,'front','Face the camera, hands together.'],
['dip','Dip',8,'reps',90,250,'side','Upright body, bend and lock the elbows.'],
['pike','Pike push-up',8,'reps',100,300,'side','Hips high, head toward the floor.'],
['pullup','Pull-up',3,'reps',150,450,'front','Hang fully, pull high. Keep your hands in frame.'],
['lsit','L-sit',10,'sec',200,600,'side','Legs straight and level, hands under you.']
].map(([id,name,target,unit,points,unlock,view,tip])=>({id,name,target,unit,points,unlock,view,tip}));
if(typeof module!=='undefined')module.exports=M;else g.MISSIONS=M;})(this);

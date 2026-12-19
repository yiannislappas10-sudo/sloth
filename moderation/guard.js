const isId=id=>typeof id==="string"&&/^\d{17,20}$/.test(id);
async function checkTarget(interaction,userId,{allowMissing=false,capability}={}){
 const g=interaction.guild;
 if(!g||!isId(userId))throw Error("Choose a valid Discord member.");
 if(userId===interaction.user.id||userId===g.ownerId||userId===interaction.client.user.id||userId===process.env.HVI_ULTIMATE_OWNER_ID)throw Error("This member is protected.");
 const actor=await g.members.fetch({user:interaction.user.id,force:true});
 let member;try{member=await g.members.fetch({user:userId,force:true});}
 catch(e){if(!allowMissing||Number(e.code)!==10007)throw e;return null;}
 if(actor.id!==g.ownerId&&actor.roles.highest.comparePositionTo(member.roles.highest)<=0)throw Error("You cannot moderate a member with an equal or higher role.");
 if(capability&&!member[capability])throw Error("Sloth lacks the permission or role hierarchy to perform this action.");
 return member;
}
function canConfirmPending(pending,interaction){
 return !!pending&&pending.moderatorId===interaction.user.id&&pending.guildId===interaction.guildId;
}
module.exports={isId,checkTarget,canConfirmPending};


#pragma once   #include "AIState.h"   namespace CyberSkate {   class CrewAI {   public:       CrewAI();       void Patrol();       void ChallengePlayer();       void Retreat();       AIState GetState() const;   private:       int crewSize;       AIState state;   };   }  

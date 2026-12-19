
#include "PlayerAnimation.h"     namespace CyberSkate {     void PlayerAnimation::Skate() {       animator.SetState(         AnimationState::Skate     );   }       void PlayerAnimation::Grind() {       animator.SetState(         AnimationState::Grind     );   }     }  

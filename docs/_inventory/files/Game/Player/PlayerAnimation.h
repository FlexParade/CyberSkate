
#pragma once   #include "../Animation/AnimationController.h"     namespace CyberSkate {     class PlayerAnimation {   public:         PlayerAnimation();           void Update();         void Skate();         void Jump();         void Grind();         void Trick();       private:         AnimationController animator;     };     }  


#pragma once   #include "../../Engine/Input/InputManager.h"     namespace CyberSkate {     class PlayerInputController {   public:         PlayerInputController();           void Update();       private:         InputManager* input;     };     }  


#pragma once   #include "InputButton.h" #include "InputAxis.h"     namespace CyberSkate {     class InputManager {   public:         InputManager();           void Update();           bool Pressed(         InputButton button     );         float GetAxis(         InputAxis axis     );       private:         float moveX;       float moveY;     };     }  

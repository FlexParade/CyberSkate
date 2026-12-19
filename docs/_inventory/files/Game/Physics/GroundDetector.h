
#pragma once     namespace CyberSkate {     class GroundDetector {   public:         GroundDetector();           bool IsGrounded();           void CheckGround();       private:         bool grounded;     };     }  

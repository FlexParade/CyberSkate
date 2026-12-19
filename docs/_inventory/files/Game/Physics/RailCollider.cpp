
#include "RailCollider.h"     namespace CyberSkate {     RailCollider::RailCollider() {       active = false;   }       bool RailCollider::DetectPlayer() {       return false;   }       void RailCollider::AttachGrind() {       active = true;   }       void RailCollider::ReleaseGrind() {       active = false;   }     }  

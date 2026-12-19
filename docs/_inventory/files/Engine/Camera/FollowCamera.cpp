
#include "FollowCamera.h"     namespace CyberSkate {     FollowCamera::FollowCamera() {       offset =         Vector3(0,5,-8);   }       void FollowCamera::Follow(     Vector3 target ) {       position =         target + offset;   }       Vector3 FollowCamera::GetPosition() {       return position;   }     }  


#include "RampPhysics.h"     namespace CyberSkate {     float RampPhysics::CalculateLaunch(     float speed,     float angle ) {       return speed +            angle * 9.8f;   }     }  

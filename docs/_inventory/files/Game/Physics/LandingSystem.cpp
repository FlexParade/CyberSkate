
#include "LandingSystem.h"     namespace CyberSkate {     LandingSystem::LandingSystem() {       impact = 0.0f;   }       void LandingSystem::Land(     float height ) {       impact = height;   }       float LandingSystem::GetImpact() {       return impact;   }     }  

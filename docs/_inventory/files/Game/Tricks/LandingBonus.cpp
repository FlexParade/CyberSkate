
#include "LandingBonus.h"     namespace CyberSkate {     int LandingBonus::Calculate(     float balance,     float height ) {       int bonus = 0;         if(balance > 0.9f)     {           bonus += 500;       }         if(height > 10.0f)     {           bonus += 500;       }         return bonus;   }     }  

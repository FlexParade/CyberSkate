
#pragma once   #include "CharacterData.h"   #include <vector>     namespace CyberSkate {     class CharacterDatabase {   public:         CharacterDatabase();           void LoadCharacters();           CharacterData GetCharacter(         std::string id     );       private:         std::vector<CharacterData> characters;     };     }  

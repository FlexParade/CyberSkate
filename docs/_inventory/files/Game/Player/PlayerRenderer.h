
#pragma once   #include "../../Engine/Rendering/Mesh.h"     namespace CyberSkate {     class PlayerRenderer {   public:         PlayerRenderer();         void Load();         void Draw();       private:         Mesh playerMesh;     };     }  

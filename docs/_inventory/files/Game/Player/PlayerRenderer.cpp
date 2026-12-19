
#include "PlayerRenderer.h"     namespace CyberSkate {     PlayerRenderer::PlayerRenderer() {   }       void PlayerRenderer::Load() {       playerMesh.CreateCube();   }       void PlayerRenderer::Draw() {       playerMesh.Draw();   }     }  

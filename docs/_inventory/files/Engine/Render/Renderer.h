
#pragma once   #include "../Core/Window.h"     namespace CyberSkate {     class Renderer {   public:         Renderer();         bool Initialize();         void BeginFrame();         void Draw();         void EndFrame();       private:         Window window;     };     }  

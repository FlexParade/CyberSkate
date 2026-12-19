
#pragma once   #include <string>   namespace CyberSkate {   class UIElement {   public:       UIElement();       virtual void Update(float dt);       virtual void Draw();       void SetVisible(bool visible);       bool IsVisible() const;   protected:       bool visible;       std::string name;   };   }  

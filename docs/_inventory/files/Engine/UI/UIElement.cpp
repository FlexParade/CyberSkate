
#include "UIElement.h"   namespace CyberSkate {   UIElement::UIElement() {     visible = true; }   void UIElement::Update(float dt) {   }   void UIElement::Draw() {   }   void UIElement::SetVisible(bool state) {     visible = state; }   bool UIElement::IsVisible() const {     return visible; }   }  

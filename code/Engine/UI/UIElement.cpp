#include "UIElement.h"

namespace CyberSkate
{
UIElement::UIElement()
{
    visible = true;
}

void UIElement::Update(float dt)
{
    (void)dt; // base element is static; animated widgets override
}

void UIElement::Draw() {}

void UIElement::SetVisible(bool state)
{
    visible = state;
}

bool UIElement::IsVisible() const
{
    return visible;
}
} // namespace CyberSkate

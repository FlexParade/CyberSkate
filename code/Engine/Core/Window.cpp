#include "Window.h"
#include <utility>

namespace CyberSkate
{
Window::Window()
{
    opened = false;
    width = 0;
    height = 0;
}

bool Window::Create(int w, int h, std::string newTitle)
{
    if (w <= 0 || h <= 0)
        return false;
    width = w;
    height = h;
    title = std::move(newTitle);
    opened = true;
    return true;
}

void Window::Close()
{
    opened = false;
}

bool Window::ShouldClose()
{
    return !opened;
}
} // namespace CyberSkate

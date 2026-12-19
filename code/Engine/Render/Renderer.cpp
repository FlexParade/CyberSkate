#include "Renderer.h"

namespace CyberSkate
{
Renderer::Renderer() {}

bool Renderer::Initialize()
{
    return window.Create(1280, 720, "CyberSkate Alpha");
}

void Renderer::BeginFrame()
{ /*         Clear screen           Prepare rendering       */
}

void Renderer::Draw()
{ /*         Draw:           World         Player         NPCs         Effects         UI       */
}

void Renderer::EndFrame()
{ /*         Present frame       */
}
} // namespace CyberSkate

#include "TrickInputBuffer.h"

namespace CyberSkate
{
void TrickInputBuffer::AddInput(int input)
{
    AddInput(input, now);
}

void TrickInputBuffer::AddInput(int input, float time)
{
    now = time;
    inputs.push_back(input);
    times.push_back(time);
    Update(time);
}

void TrickInputBuffer::Update(float time)
{
    now = time;
    while (!times.empty() && now - times.front() > window)
    {
        times.erase(times.begin());
        inputs.erase(inputs.begin());
    }
}

bool TrickInputBuffer::CheckCombo()
{
    if (inputs.size() < 2)
        return false;
    return inputs[inputs.size() - 1] == inputs[inputs.size() - 2];
}

void TrickInputBuffer::Clear()
{
    inputs.clear();
    times.clear();
}
} // namespace CyberSkate

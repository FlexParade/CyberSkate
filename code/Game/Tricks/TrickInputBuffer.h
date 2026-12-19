#pragma once
#include <vector>

namespace CyberSkate
{
// Buffers trick button inputs (InputAction ids) inside a timing window.
// CheckCombo() is true when the same input is pressed twice in the window
// (double-tap = signature / special trick trigger).
class TrickInputBuffer
{
  public:
    void AddInput(int input);
    void AddInput(int input, float time);
    bool CheckCombo();
    void Clear();
    void Update(float time);
    float window = 0.35f;

  private:
    std::vector<int> inputs;
    std::vector<float> times;
    float now = 0.0f;
};
} // namespace CyberSkate

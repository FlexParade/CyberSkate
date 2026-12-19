
#pragma once   #include <vector>     namespace CyberSkate {     class TrickInputBuffer {   public:         void AddInput(         int input     );         bool CheckCombo();           void Clear();       private:         std::vector<int> inputs;     };     }  

Feature: Answer questions during a conversation
  Scenario: Answer while Pi continues checking the workspace
    Given Pi asks about the export while working
    When I open Pi Web UI
    And I send "Plan an export."
    Then I can see the recommended export choice while Pi is working
    When I choose the recommended export option
    Then the transcript shows "Noted your answer: New files only"
    When I reload Pi Web UI
    Then my chosen export option is read-only

  Scenario: Answer two independent questions from separate windows
    Given Pi asks about both the export scope and destination
    When I open Pi Web UI
    And I send "Plan an export."
    Then the transcript shows "I checked the export directory."
    When I answer the export question from two windows at once
    Then both windows show the same single answer
    When I enter "Downloads" as the export destination
    Then the transcript shows "Noted your answer: Downloads"
    When I reload Pi Web UI
    Then both answers remain visible

  Scenario: Reply to a free text question after Pi finishes
    Given Pi asks only for an export destination
    When I open Pi Web UI
    And I send "Plan an export."
    Then the transcript shows "I checked the export directory."
    And the composer is ready for the next message
    When I enter "Desktop" as the export destination
    Then the transcript shows "Noted your answer: Desktop"

  Scenario: Rewind after an unanswered question
    Given Pi asks only for an export destination
    When I open Pi Web UI
    And I send "Plan an export."
    Then the transcript shows "I checked the export directory."
    When I rewind to the discussion of the export directory
    Then the previous question is read-only

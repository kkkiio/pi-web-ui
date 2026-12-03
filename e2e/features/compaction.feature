Feature: Context compaction

  @p0
  Scenario: I can read the result of a manual compaction after refreshing
    Given Pi has conversation history ready for manual compaction
    When I request compaction from the command palette
    Then I see one compaction status
    And the completed compaction has one expandable summary
    And the summary is still available after I refresh

  @p0
  Scenario: Automatic compaction leaves a record in the conversation
    Given Pi has conversation history ready for automatic compaction
    When I send a follow-up that brings the context near capacity
    Then I see one compaction status
    And the completed compaction has one expandable summary

  @p0
  Scenario: Compaction of a new conversation explains why it failed
    Given Pi has an empty conversation
    When I request compaction from the command palette
    Then I see that the session is too small to compact
